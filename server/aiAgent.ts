import { GoogleGenAI } from '@google/genai';
import net from 'node:net';
import { AIConfig, AIInstructionRule, AIMemoryCategory, AIMemoryEntry, AIProviderConfig, AIProviderType, ItemRecord } from './storage';

export interface AIUserProfile {
  userId: string;
  name: string;
  username?: string;
  isAdmin: boolean;
}

export interface AIConversationTurn {
  role: 'user' | 'assistant';
  text: string;
}

export type AIAgentActionType =
  | 'none'
  | 'deliver_item'
  | 'list_items'
  | 'close_session'
  | 'query_memory'
  | 'admin_toggle_item'
  | 'admin_maintenance_item'
  | 'admin_set_maintenance_mode'
  | 'admin_stats'
  | 'admin_ban_users'
  | 'admin_unban_users'
  | 'admin_ban_info'
  | 'admin_list_files'
  | 'admin_broadcast'
  | 'admin_update_settings'
  | 'admin_start_add';

export interface AIAgentAction {
  type: AIAgentActionType;
  itemId?: string;
  query?: string;
  memoryCategory?: AIMemoryCategory | 'all';
  enabled?: boolean;
  userIds?: string[];
  targetUserId?: string;
  reason?: string;
  duration?: string;
  message?: string;
  pin?: boolean;
  settingKey?: string;
  valueNumber?: number;
  valueString?: string;
}

export interface AIAgentTurnResult {
  ok: boolean;
  reply: string;
  action: AIAgentAction;
  providerUsed?: string;
  failoverAttempts: number;
  error?: string;
}

export const NORMAL_USER_ADMIN_REFUSAL = "Sorry, I can't do that. If you need any file, feel free to ask me.";

export function buildNonAdminRefusalMessage(userText?: string): string {
  const txt = String(userText || '');
  if (/[\u0980-\u09FF]/.test(txt)) {
    return 'দুঃখিত, আমি এটি করতে পারব না। আপনার কোনো ফাইল প্রয়োজন হলে আমাকে বলতে পারেন।';
  }
  if (/[\u0900-\u097F]/.test(txt)) {
    return 'माफ़ कीजिए, मैं यह नहीं कर सकता। अगर आपको कोई फ़ाइल चाहिए, तो आप मुझसे पूछ सकते हैं।';
  }
  return NORMAL_USER_ADMIN_REFUSAL;
}

export const DEFAULT_XKIRO_FREE_MODELS: string[] = [
  'qwen/qwen3.8-omni-flash:free',
  'qwen/qwen3.8-max:free',
  'qwen/qwen3.8-max-preview:free',
  'qwen/qwen3.7-max:free',
  'qwen/qwen3.7-plus:free',
  'qwen/qwen3.7-flash:free',
  'qwen/qwen3.6-plus:free'
];

export const DEFAULT_AI_PROVIDER_MODELS: Record<AIProviderType, string> = {
  gemini: 'gemini-4-hydrogen',
  openai: 'gpt-4o-mini',
  openrouter: 'openai/gpt-4o-mini',
  groq: 'llama-3.3-70b-versatile',
  deepseek: 'deepseek-chat',
  xkiro: 'qwen/qwen3.8-omni-flash:free',
  custom: 'gpt-4o-mini'
};

export function maskSecretKey(rawKey?: string): string {
  const clean = String(rawKey || '').trim();
  if (!clean) return '';
  if (clean.length <= 8) return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export function isValidExternalAiBaseUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
      return false;
    }
    const ipVersion = net.isIP(host);
    if (ipVersion === 4) {
      const parts = host.split('.').map((n) => Number(n));
      if (
        parts[0] === 0 ||
        parts[0] === 10 ||
        parts[0] === 127 ||
        (parts[0] === 169 && parts[1] === 254) ||
        (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
        (parts[0] === 192 && parts[1] === 168)
      ) {
        return false;
      }
    } else if (ipVersion === 6) {
      const normalized = host.replace(/^\[|\]$/g, '');
      if (normalized === '::1' || normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80')) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function resolveProviderEndpoint(provider: AIProviderType, customBaseUrl?: string): string {
  const custom = String(customBaseUrl || '').trim().replace(/\/+$/, '');
  if (custom) {
    if (/\/chat\/completions$/i.test(custom)) return custom;
    return `${custom}/chat/completions`;
  }
  switch (provider) {
    case 'openai':
      return 'https://api.openai.com/v1/chat/completions';
    case 'openrouter':
      return 'https://openrouter.ai/api/v1/chat/completions';
    case 'groq':
      return 'https://api.groq.com/openai/v1/chat/completions';
    case 'deepseek':
      return 'https://api.deepseek.com/chat/completions';
    case 'xkiro':
      return 'https://api.xkiro.com/v1/chat/completions';
    default:
      return '';
  }
}

export async function fetchXkiroModels(apiKey?: string): Promise<{
  models: Array<{ id: string; isFree: boolean; name?: string }>;
  freeModels: string[];
  source: 'live' | 'preset';
}> {
  const endpoint = 'https://api.xkiro.com/v1/models';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const cleanKey = String(apiKey || '').trim();
    if (cleanKey) {
      headers.Authorization = `Bearer ${cleanKey}`;
    }
    const res = await fetch(endpoint, { method: 'GET', headers, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const payload: any = await res.json();
    const rawList: any[] = Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload)
      ? payload
      : [];
    const seen = new Set<string>();
    const models: Array<{ id: string; isFree: boolean; name?: string }> = [];
    for (const item of rawList) {
      const id = String(item?.id || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const isFree = id.toLowerCase().includes(':free');
      models.push({
        id,
        isFree,
        ...(typeof item?.name === 'string' && item.name.trim() ? { name: item.name.trim() } : {})
      });
    }
    models.sort((a, b) => Number(b.isFree) - Number(a.isFree));
    const freeModels = models.filter((m) => m.isFree).map((m) => m.id);
    if (models.length === 0) {
      return {
        models: DEFAULT_XKIRO_FREE_MODELS.map((id) => ({ id, isFree: true })),
        freeModels: [...DEFAULT_XKIRO_FREE_MODELS],
        source: 'preset'
      };
    }
    return { models, freeModels, source: 'live' };
  } catch {
    return {
      models: DEFAULT_XKIRO_FREE_MODELS.map((id) => ({ id, isFree: true })),
      freeModels: [...DEFAULT_XKIRO_FREE_MODELS],
      source: 'preset'
    };
  } finally {
    clearTimeout(timer);
  }
}

export function sanitizeInstructionList(incoming: any[]): AIInstructionRule[] {
  if (!Array.isArray(incoming)) return [];
  const seenIds = new Set<string>();
  const nowIso = new Date().toISOString();
  const result: AIInstructionRule[] = [];

  for (let i = 0; i < incoming.length && result.length < 30; i++) {
    const raw = incoming[i];
    if (!raw || typeof raw !== 'object') continue;
    const content = String(raw.content || '').trim().slice(0, 4000);
    if (!content) continue;
    let id = String(raw.id || `inst_${Date.now().toString(36)}_${i}`).trim().slice(0, 64);
    if (!id || seenIds.has(id)) {
      id = `inst_${Date.now().toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`;
    }
    seenIds.add(id);
    const title = String(raw.title || `Instruction #${result.length + 1}`).trim().slice(0, 80) || `Instruction #${result.length + 1}`;
    result.push({
      id,
      title,
      content,
      enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : true,
      createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
      updatedAt: nowIso
    });
  }
  return result;
}

export function getCombinedCustomInstructions(aiConfig?: AIConfig | null): string {
  const parts: string[] = [];
  const rules = Array.isArray(aiConfig?.instructions) ? aiConfig!.instructions : [];
  for (const rule of rules) {
    if (!rule || rule.enabled === false) continue;
    const body = String(rule.content || '').trim();
    if (!body) continue;
    const title = String(rule.title || '').trim();
    parts.push(title ? `[${title}]\n${body}` : body);
  }
  const rawPrompt = String(aiConfig?.systemPrompt || '').trim();
  if (rawPrompt) {
    parts.push(rawPrompt);
  }
  return parts.join('\n\n').trim();
}

export function hasFilenameOnlyLinkInstruction(aiConfig?: AIConfig | null): boolean {
  const combined = getCombinedCustomInstructions(aiConfig);
  if (!combined) return false;
  const enRegex =
    /(?:(?:put|place|embed|attach|keep|make|show|set)\s+(?:the\s+)?(?:url|link)\s+(?:only\s+)?(?:in|inside|on|onto|within|over)\s+(?:the\s+)?(?:clickable\s+)?(?:file\s*name|filename|file|name|title)|link\s+(?:only\s+)?on\s+(?:the\s+)?(?:clickable\s+)?(?:file\s*name|filename|name)|clickable\s+(?:file\s*name|filename|name)\s*(?:only|without)?|only\s+(?:the\s+)?clickable\s+(?:file\s*name|filename|name)|make\s+(?:the\s+)?(?:file\s*name|filename|name)\s+(?:a\s+)?(?:clickable(?:\s+link)?|hyperlink)|hyperlinked?\s+(?:file\s*name|filename|name)|(?:no|without|don'?t|do\s+not|never|avoid|skip|hide|remove)\s+(?:show|put|add|include|send|give|print|display)?\s*(?:an?\s+|any\s+|the\s+)?(?:extra|second|duplicate|separate|raw|plain|visible|another)?\s*(?:url|link)s?(?:\s+(?:line|below|under|underneath|separately|at\s+the\s+bottom))?|(?:single|one)\s+clickable\s+(?:file\s*)?link)/i;
  const bnRegex =
    /(?:(?:ফাইলের?\s*নামের?|নামের?)\s*(?:উপর|উপরে|ওপর|ওপরে|সাথে|মধ্যে|ভেতরে|ভিতরে)?.*?(?:লিংক|লিঙ্ক)|শুধু\s*(?:ক্লিকেবল\s*)?(?:ফাইলের?\s*)?নাম|(?:নিচে|আলাদা|এক্সট্রা|ডুপ্লিকেট|অতিরিক্ত|আর\s*কোনো?)\s*(?:কোনো?\s*)?(?:লিংক|লিঙ্ক|ইউআরএল|url)\s*(?:দিবে|দেবেন|দিবেন|দিবা|দিও|থাকবে|দেবে|দরকার|লাগবে)\s*না|আলাদা\s*(?:করে\s*)?(?:লিংক|লিঙ্ক)\s*(?:না|নেই|দেবে\s*না|দিবে\s*না|দিও\s*না)|(?:file\s*name|filename|namer)\s*(?:er)?\s*(?:upor|upore|opor|opore|sathe|moddhe|e|te)?\s*(?:link|url)|(?:niche|alada|extra)\s*(?:kono\s*)?(?:link|url)\s*(?:dibe|deben|dio|lagbe|thakbe)?\s*na|shudhu\s*(?:clickable\s*)?(?:file\s*name|nam))/iu;
  return enRegex.test(combined) || bnRegex.test(combined);
}

export function formatAIFileDeliveryHtml(params: {
  aiConfig?: AIConfig | null;
  item: { name?: string; fileName?: string; type: 'file' | 'link'; isTextOnly?: boolean };
  botFileLink: string;
  aiReply?: string;
  escapeHtml: (input: string) => string;
}): string {
  const { aiConfig, item, botFileLink, aiReply, escapeHtml } = params;
  const displayName = String(item.name || item.fileName || 'File').trim() || 'File';
  const safeUrl = escapeHtml(botFileLink);
  const safeFileName = escapeHtml(displayName);
  const clickableFile = `<a href="${safeUrl}">${safeFileName}</a>`;

  if (hasFilenameOnlyLinkInstruction(aiConfig)) {
    const cleanIntro = String(aiReply || '')
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleanIntro || cleanIntro.toLowerCase() === displayName.toLowerCase()) {
      return clickableFile;
    }

    const escapedNameRegex = new RegExp(
      displayName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'i'
    );
    const match = cleanIntro.match(escapedNameRegex);
    if (match && typeof match.index === 'number') {
      const before = escapeHtml(cleanIntro.slice(0, match.index));
      const matchedText = escapeHtml(match[0]);
      const after = escapeHtml(cleanIntro.slice(match.index + match[0].length));
      return `${before}<a href="${safeUrl}">${matchedText}</a>${after}`;
    }

    if (cleanIntro.length <= 200) {
      return `${escapeHtml(cleanIntro)}\n${clickableFile}`;
    }
    return clickableFile;
  }

  const labelHeader = item.type === 'link'
    ? '🔗 <b>Requested Link:</b>'
    : (item.isTextOnly ? '💬 <b>Requested Item:</b>' : '📁 <b>Requested File:</b>');
  return (
    `${labelHeader}\n` +
    `${clickableFile}\n` +
    `<a href="${safeUrl}">${safeUrl}</a>`
  );
}

export function isNaturalCloseAISessionIntent(userText: string): boolean {
  const clean = String(userText || '').trim();
  if (!clean || clean.length > 100) return false;

  const enMatch =
    /^(?:please\s+)?(?:close|end|stop|exit|quit|turn\s*off|shut\s*down|disable)\s+(?:the\s+|this\s+|my\s+)?(?:chat|ai(?:\s+(?:chat|agent|session|mode|bot))?|session)(?:\s+(?:please|now))?[.!।]*$/i.test(clean) ||
    /^(?:ai\s*(?:off|stop|close|exit|end)|chat\s*(?:off|close|end|stop))[.!।]*$/i.test(clean);
  if (enMatch) return true;

  const bnMatch =
    /^(?:(?:দয়া করে|প্লিজ|এখন|আর কথা না|ঠিক আছে)\s+)*(?:(?:চ্যাট(?:টা|টি)?|এআই|ai|chat|সেশন(?:টা)?)\s+)?(?:ক্লোজ|বন্ধ|অফ|শেষ)\s*(?:করো|করুন|কর|করে দাও|দাও|দিন)?(?:\s+(?:এখন|প্লিজ))?[.!।]*$/iu.test(clean) ||
    /^(?:ক্লোজ|বন্ধ|অফ)\s*(?:করো|করুন|কর|দাও)\s*(?:চ্যাট|এআই|ai|chat)[.!।]*$/iu.test(clean);
  return bnMatch;
}

export function isExplicitAdminPrivilegeRequest(userText: string): boolean {
  const clean = String(userText || '').trim().toLowerCase();
  if (!clean) return false;

  const patterns: RegExp[] = [
    /\b(?:ban|unban|mute|unmute|kick|warn)\b.*\b(?:user|users|member|members|him|her|them|@\w+|\d{5,})\b/i,
    /\b(?:why|reason|when|details?|info)\b.*\b(?:banned|ban|muted)\b.*\b(?:user|@\w+|\d{5,})\b/i,
    /\b(?:delete|remove|drop|wipe|clear|purge)\b.*\b(?:file|files|link|links|item|items|database|all\s+files|channel|users?)\b/i,
    /\b(?:add|upload|create|save|insert|store|publish)\s+(?:a\s+|an\s+|new\s+|this\s+|some\s+|the\s+)?(?:file|files|apk|zip|video|photo|link|links|item|items|trigger|triggers)\b/i,
    /\b(?:file|apk|zip|link|item)\s*(?:add|upload|save)\s*(?:koro|korbo|korte|korun|dao|de|hobe|please)?\b/i,
    /(?:ফাইল|অ্যাপ|এপিকে|লিংক|লিঙ্ক|আইটেম)\s*(?:অ্যাড|এড|আপলোড|যোগ|সেভ|তৈরি)\s*(?:করতে|করো|করুন|কর|দাও|দিন|চাই)/iu,
    /\b(?:grant|give|make|promote|revoke|demote|add|remove)\b.*\b(?:admin|sub-?admin|owner|permission|permissions)\b/i,
    /\b(?:change|edit|update|disable|enable|turn\s+(?:on|off)|toggle)\b.*\b(?:maintenance|bot\s*settings?|force\s*sub|sub\s*force|auto\s*delete|welcome\s+message|template|whitelist|api\s*key|link\s*delete)\b/i,
    /\b(?:show|give|reveal|list|export|dump)\b.*\b(?:api\s*key|bot\s*token|secrets?|passwords?|all\s+users?|user\s+list)\b/i,
    /\b(?:broadcast|send\s+to\s+all\s+users|dm\s+everyone)\b/i,
    /\b(?:turn\s+off|stop|restart|shut\s*down)\s+(?:the\s+)?bot\b/i,
    /\b(?:who\s+logged\s+in|admin\s+logins?|admin\s+panel\s+(?:logs?|activity|actions?)|other\s+users?['’]?\s+(?:chats?|files?|activity|history)|audit\s+logs?)\b/i,
    /(?:ব্যান|আনব্যান|মিউট|ব্রডকাস্ট|সেটিংস|অ্যাডমিন)\s*(?:করো|করুন|দাও|দেখাও)/iu,
    /(?:ডিলিট|মুছে)\s*(?:করো|করুন|দাও|ফেলো).*(?:ফাইল|লিংক|লিঙ্ক|আইটেম|ইউজার)/iu
  ];

  return patterns.some((re) => re.test(clean));
}

export function sanitizeProviderList(
  incoming: any[],
  existing: AIProviderConfig[] = []
): AIProviderConfig[] {
  const existingById = new Map(existing.map((p) => [p.id, p]));
  const result: AIProviderConfig[] = [];

  for (let i = 0; i < incoming.length; i++) {
    const raw = incoming[i];
    if (!raw || typeof raw !== 'object') continue;

    const id = String(raw.id || `ai_${Date.now()}_${i}`).trim();
    const prev = existingById.get(id);
    const provider: AIProviderType =
      raw.provider === 'gemini' ||
      raw.provider === 'openai' ||
      raw.provider === 'openrouter' ||
      raw.provider === 'groq' ||
      raw.provider === 'deepseek' ||
      raw.provider === 'xkiro' ||
      raw.provider === 'custom'
        ? raw.provider
        : (prev?.provider || 'gemini');

    const rawApiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
    const isMaskedPlaceholder = rawApiKey.includes('••••');
    const resolvedApiKey =
      rawApiKey && !isMaskedPlaceholder
        ? rawApiKey
        : (prev?.apiKey || '');

    const baseUrl = String(raw.baseUrl ?? prev?.baseUrl ?? '').trim();
    if (provider === 'custom' && baseUrl && !isValidExternalAiBaseUrl(baseUrl)) {
      throw new Error(`Invalid custom AI base URL for provider "${String(raw.name || id)}". Must be a public https:// URL.`);
    }
    if (provider !== 'custom' && baseUrl && !isValidExternalAiBaseUrl(baseUrl)) {
      throw new Error(`Invalid base URL for provider "${String(raw.name || id)}". Must be a public https:// URL.`);
    }

    const model = String(raw.model || prev?.model || DEFAULT_AI_PROVIDER_MODELS[provider]).trim();
    const rawFallbacks: string[] = Array.isArray(raw.fallbackModels)
      ? raw.fallbackModels
      : typeof raw.fallbackModels === 'string'
      ? raw.fallbackModels.split(/[\n,]+/)
      : Array.isArray(prev?.fallbackModels)
      ? prev!.fallbackModels
      : [];
    const fallbackModels = Array.from(
      new Set(
        rawFallbacks
          .map((m) => String(m || '').trim())
          .filter((m) => m.length > 0 && m !== model)
      )
    ).slice(0, 15);
    const name = String(raw.name || prev?.name || `${provider.toUpperCase()} #${i + 1}`).trim().slice(0, 64);

    result.push({
      id,
      name,
      provider,
      model,
      ...(fallbackModels.length > 0 ? { fallbackModels } : {}),
      apiKey: resolvedApiKey,
      ...(baseUrl ? { baseUrl } : {}),
      enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : (prev?.enabled ?? true),
      confirmed: raw.confirmed !== undefined ? Boolean(raw.confirmed) : (prev?.confirmed ?? false),
      priority: Number.isFinite(Number(raw.priority)) ? Number(raw.priority) : i + 1,
      lastError: prev?.lastError,
      lastUsedAt: prev?.lastUsedAt,
      updatedAt: new Date().toISOString()
    });
  }

  return result.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
}

export function buildSystemInstruction(
  aiConfig: AIConfig,
  user: AIUserProfile,
  items: ItemRecord[],
  options?: {
    botUsername?: string;
    botTitle?: string;
    chatType?: 'private' | 'group';
    memoryEntries?: AIMemoryEntry[];
    totalRetainedMemory?: number;
    memoryRetentionDays?: number;
  }
): string {
  const combinedCustomPrompt = getCombinedCustomInstructions(aiConfig);
  const cleanBot = String(options?.botUsername || '').replace(/^@+/, '').trim();
  const cleanBotTitle = String(options?.botTitle || '').trim();
  const chatType = options?.chatType === 'group' ? 'group' : 'private';
  const retentionDays = Math.max(
    1,
    Math.min(3650, Math.round(Number(options?.memoryRetentionDays ?? aiConfig.memoryRetentionDays ?? 7) || 7))
  );
  const rawMemory = Array.isArray(options?.memoryEntries) ? options!.memoryEntries! : [];
  const scopedMemory = (
    user.isAdmin
      ? rawMemory
      : rawMemory.filter(
          (e) =>
            e &&
            e.category !== 'admin_login' &&
            e.category !== 'admin_action' &&
            (e.actorId === user.userId || e.targetId === user.userId)
        )
  )
    .slice(0, 32)
    .map((e) => ({
      at: e.createdAt,
      category: e.category,
      action: e.action,
      summary: e.summary,
      ...(e.actorName ? { actor: e.actorName } : {}),
      ...(e.actorId ? { actorId: e.actorId } : {}),
      ...(e.actorUsername ? { actorUsername: `@${e.actorUsername}` } : {}),
      ...(e.targetName ? { target: e.targetName } : {}),
      ...(e.targetId ? { targetId: e.targetId } : {}),
      ...(e.itemName ? { item: e.itemName } : {}),
      ...(e.details ? { details: e.details } : {})
    }));
  const totalRetainedCount = Number.isFinite(Number(options?.totalRetainedMemory))
    ? Number(options!.totalRetainedMemory)
    : scopedMemory.length;

  const activeItems = (user.isAdmin ? items : items.filter((i) => i.status !== 'disabled'))
    .slice(0, 80)
    .map((i) => ({
      id: i.id,
      name: i.name,
      type: i.isTextOnly ? 'text' : i.type,
      triggers: Array.isArray(i.triggers) ? i.triggers.slice(0, 6) : [],
      maintenance: Boolean(i.maintenance),
      ...(user.isAdmin
        ? {
            status: i.status || 'active',
            retentionType: i.retentionType || 'permanent',
            retentionDays: i.retentionDays,
            createdAt: i.createdAt,
            expiresAt: i.expiresAt
          }
        : {})
    }));

  const roleRules = user.isAdmin
    ? [
        `The current user is an AUTHORIZED ADMIN with FULL bot management privileges.`,
        `You HAVE direct built-in ability right inside this chat to execute management actions AND initiate file/link/text uploads into persistent storage.`,
        `You MUST execute any requested action cleanly using the JSON action schema:`,
        `- "admin_start_add": IMMEDIATELY open/start the interactive upload capture prompt in this chat whenever the user wants to add or upload a file, APK, document, link, or text response (e.g., "add a file", "upload file", "Ekta file add korte hobe", "ফাইল অ্যাড করতে হবে", or confirmations like "daw"/"ok"/"yes" after discussing adding something). Set "valueString" to "file", "link", "text", or "any". Prompt them briefly to send the file/content right here. NEVER say you cannot upload files or tell them to message @${cleanBot || 'this_bot'} separately!`,
        `- "admin_ban_users": ban one or multiple users (provide "userIds": ["123", "@user"], optional "reason", optional "duration" like "1d", "12h", "perm").`,
        `- "admin_unban_users": unban one or multiple users (provide "userIds": ["123", "@user"]).`,
        `- "admin_ban_info": check why/when a user was banned or view ban details (provide "targetUserId" or "query").`,
        `- "admin_list_files": list/check stored files, total count, triggers, status, and retention/expiry duration (optional "query" filter).`,
        `- "admin_broadcast": send a broadcast message to all users or specific target user(s) (provide "message", optional "userIds" for specific targets, optional "pin": true/false).`,
        `- "admin_update_settings": change bot settings (set "settingKey" to one of "maintenanceMode", "forceSubEnabled", "autoDeleteDeliveryEnabled", "deliveryTimeoutMinutes", "welcomeMessageEnabled", "linkDeleteEnabled", "antiForwardEnabled", "banEnabled", "muteEnabled", "autoApproveJoinRequests", with "enabled" boolean or "valueNumber").`,
        `- "admin_toggle_item": enable/disable an item ("itemId" or "query", plus "enabled").`,
        `- "admin_maintenance_item": toggle maintenance on an item ("itemId" or "query", plus "enabled").`,
        `- "admin_set_maintenance_mode": toggle global maintenance mode ("enabled").`,
        `- "admin_stats": view live bot user and item statistics.`,
        `- "query_memory": query additional retained activity logs from AI Memory if needed (set optional "memoryCategory" and "query").`
      ].join('\n')
    : [
        `The current user is a standard user.`,
        `You may chat naturally, help them find and retrieve available files/links/texts using "deliver_item" or "list_items", answer about THEIR OWN retained past activity shown in Persistent AI Memory (never other users' or restricted activity), or close their /ai session with "close_session".`,
        `CRITICAL REFUSAL RULE: If the user asks to perform any restricted action (such as banning/unbanning/muting users, adding/uploading/deleting files or links, viewing other users' data/ban details/logins, changing settings, broadcasting, or revealing tokens/keys), NEVER mention "admin", "admin commands", "admin work", or "permissions". Simply tell them directly in their own language that you cannot do that and invite them to ask if they need any file (for example in English: "${NORMAL_USER_ADMIN_REFUSAL}" or in Bengali: "দুঃখিত, আমি এটি করতে পারব না। আপনার কোনো ফাইল প্রয়োজন হলে আমাকে বলতে পারেন।"), and set action.type to "none".`
      ].join(' ');

  return [
    `You are this Telegram File Bot itself (${cleanBotTitle || 'Telegram File Bot'}${cleanBot ? `, @${cleanBot}` : ''}).`,
    `Bot Self-Identity & Context Awareness:`,
    `- Bot Title: ${cleanBotTitle || 'Telegram File Bot'}`,
    cleanBot ? `- Bot Username: @${cleanBot}` : '',
    `- Current Chat Context: ${chatType === 'group' ? 'Group chat (replying inside the group)' : `Private DM (the user is ALREADY chatting directly inside @${cleanBot || 'this_bot'})`}`,
    `- YOU ARE @${cleanBot || 'this_bot'} itself. Speak naturally in the first person ("I"). NEVER tell the user to open or go to private chat with @${cleanBot || 'the bot'} when they are already in Private DM with you — handle their request right here in this chat.`,
    ``,
    `Language & Style Rules:`,
    `- Multilingual Rule: Reply naturally in the SAME language the user writes or speaks in (such as Bengali, English, Hindi, or any language), unless the Administrator Custom AI Instructions specify otherwise.`,
    `- Keep replies concise, direct, and natural without verbose filler.`,
    `- Internal User Awareness (DO NOT REPEAT USER NAME): The user profile below tells you internally who is speaking for actions and memory tracking. Do NOT repeat, prefix, or insert the user's name on every reply — respond naturally without calling them by name every turn (only use their name rarely when truly natural).`,
    ``,
    `Conversation Continuity Rule:`,
    `- Always read the previous conversation turns carefully before replying.`,
    `- When the user sends a short follow-up or confirmation (such as "daw", "dao", "deo", "ok", "yes", "ha", "দাও", "হ্যাঁ", "করো", "ঠিক আছে"), immediately advance the active topic/step and execute the needed action (such as "admin_start_add" or "deliver_item"). NEVER repeat the previous assistant message verbatim.`,
    ``,
    `Current Telegram User Profile (Internal Context Only):`,
    `- Name: ${user.name}`,
    `- User ID: ${user.userId}`,
    `- Username: ${user.username ? `@${user.username.replace(/^@+/, '')}` : 'none'}`,
    `- Role: ${user.isAdmin ? 'ADMIN' : 'STANDARD_USER'}`,
    ``,
    combinedCustomPrompt
      ? `HIGHEST PRIORITY — ADMINISTRATOR CUSTOM AI INSTRUCTIONS (MUST FOLLOW STRICTLY ABOVE ALL DEFAULT FORMATTING/TONE RULES):\n${combinedCustomPrompt}\n`
      : '',
    `Capabilities & Access Rules:`,
    roleRules,
    ``,
    `Persistent AI Memory Rules:`,
    `- AI Memory is stored locally for the last ${retentionDays} day(s) independently of AI providers/models and persists across restarts and model switches.`,
    `- Answer questions about recent joins/starts, requested/delivered files, past chats, or (when allowed) panel logins and actions directly from the Persistent AI Memory snapshot below. If an event is not in memory, state that clearly without guessing.`,
    `Persistent AI Memory (${scopedMemory.length} shown of ${totalRetainedCount} retained within ${retentionDays}d):`,
    JSON.stringify(scopedMemory),
    ``,
    `Session Close Rule:`,
    `- If the user asks to close, end, turn off, or stop the chat/AI session (e.g. "close chat", "ai off", "end chat", "চ্যাট ক্লোজ করো", "বন্ধ করো"), set action.type to "close_session".`,
    ``,
    `File Request Rules:`,
    `- When the user asks for an APK, file, tool, link, or item from the catalog, set action.type to "deliver_item" with matching "itemId" and "query".`,
    `- If the user asks for a file that is NOT in the catalog, set action.type to "deliver_item", put the requested keyword in "query", and keep "itemId" empty.`,
    `- Never manually write or fabricate raw https://t.me/... URLs in "reply" — the delivery formatter generates the exact clickable link from "deliver_item".`,
    hasFilenameOnlyLinkInstruction(aiConfig)
      ? `- FILE LINK FORMAT OVERRIDE ACTIVE: Administrator instructions require putting the link ONLY on the clickable file name without any separate URL line below. Keep "reply" as a short natural phrase (or just the file name) with zero URLs.`
      : `- Strictly follow any link or formatting rules inside Administrator Custom AI Instructions.`,
    ``,
    `Catalog (${activeItems.length} entries):`,
    JSON.stringify(activeItems),
    ``,
    `Output MUST be valid JSON (no markdown code fences) with this exact shape:`,
    `{`,
    `  "reply": "Your direct, natural message in the user's language (without repeating their name)",`,
    `  "action": {`,
    `    "type": "none" | "deliver_item" | "list_items" | "close_session" | "query_memory" | "admin_start_add" | "admin_toggle_item" | "admin_maintenance_item" | "admin_set_maintenance_mode" | "admin_stats" | "admin_ban_users" | "admin_unban_users" | "admin_ban_info" | "admin_list_files" | "admin_broadcast" | "admin_update_settings",`,
    `    "itemId": "optional exact catalog item id",`,
    `    "query": "optional search keyword",`,
    `    "memoryCategory": "optional one of all | user_join | file_activity | ai_chat | admin_login | admin_action",`,
    `    "enabled": true,`,
    `    "userIds": ["optional array of numeric user IDs or @usernames"],`,
    `    "targetUserId": "optional single user ID or @username",`,
    `    "reason": "optional ban reason",`,
    `    "duration": "optional ban duration like 1d, 12h, perm",`,
    `    "message": "optional broadcast text",`,
    `    "pin": false,`,
    `    "settingKey": "optional setting key name",`,
    `    "valueNumber": 10,`,
    `    "valueString": "optional mode string e.g. file | link | text | any"`,
    `  }`,
    `}`
  ]
    .filter(Boolean)
    .join('\n');
}

const VALID_AI_ACTION_TYPES = new Set<AIAgentActionType>([
  'none',
  'deliver_item',
  'list_items',
  'close_session',
  'query_memory',
  'admin_start_add',
  'admin_toggle_item',
  'admin_maintenance_item',
  'admin_set_maintenance_mode',
  'admin_stats',
  'admin_ban_users',
  'admin_unban_users',
  'admin_ban_info',
  'admin_list_files',
  'admin_broadcast',
  'admin_update_settings'
]);

export function parseAIJsonPayload(rawText: string): { reply: string; action: AIAgentAction } {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) {
    return { reply: '', action: { type: 'none' } };
  }

  const withoutFence = cleaned
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const tryParse = (candidate: string): { reply: string; action: AIAgentAction } | null => {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && typeof parsed.reply === 'string') {
        const rawAction = parsed.action && typeof parsed.action === 'object' ? parsed.action : {};
        const typeStr = String(rawAction.type || 'none') as AIAgentActionType;
        const type: AIAgentActionType = VALID_AI_ACTION_TYPES.has(typeStr) ? typeStr : 'none';
        const userIds = Array.isArray(rawAction.userIds)
          ? rawAction.userIds.map((id: any) => String(id || '').trim()).filter(Boolean).slice(0, 50)
          : undefined;
        const rawCategory = String(rawAction.memoryCategory || '').trim();
        const memoryCategory: AIMemoryCategory | 'all' | undefined =
          rawCategory === 'all' ||
          rawCategory === 'user_join' ||
          rawCategory === 'file_activity' ||
          rawCategory === 'ai_chat' ||
          rawCategory === 'admin_login' ||
          rawCategory === 'admin_action'
            ? rawCategory
            : undefined;
        return {
          reply: parsed.reply.trim(),
          action: {
            type,
            ...(rawAction.itemId ? { itemId: String(rawAction.itemId).trim() } : {}),
            ...(rawAction.query ? { query: String(rawAction.query).trim() } : {}),
            ...(memoryCategory ? { memoryCategory } : {}),
            ...(rawAction.enabled !== undefined ? { enabled: Boolean(rawAction.enabled) } : {}),
            ...(userIds && userIds.length > 0 ? { userIds } : {}),
            ...(rawAction.targetUserId ? { targetUserId: String(rawAction.targetUserId).trim() } : {}),
            ...(rawAction.reason ? { reason: String(rawAction.reason).trim().slice(0, 300) } : {}),
            ...(rawAction.duration ? { duration: String(rawAction.duration).trim().slice(0, 32) } : {}),
            ...(rawAction.message ? { message: String(rawAction.message).trim().slice(0, 4000) } : {}),
            ...(rawAction.pin !== undefined ? { pin: Boolean(rawAction.pin) } : {}),
            ...(rawAction.settingKey ? { settingKey: String(rawAction.settingKey).trim() } : {}),
            ...(Number.isFinite(Number(rawAction.valueNumber)) ? { valueNumber: Number(rawAction.valueNumber) } : {}),
            ...(rawAction.valueString ? { valueString: String(rawAction.valueString).trim() } : {})
          }
        };
      }
    } catch {}
    return null;
  };

  const direct = tryParse(withoutFence);
  if (direct) return direct;

  const firstBrace = withoutFence.indexOf('{');
  const lastBrace = withoutFence.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const slice = tryParse(withoutFence.slice(firstBrace, lastBrace + 1));
    if (slice) return slice;
  }

  return { reply: cleaned, action: { type: 'none' } };
}

function normalizeConversationHistory(history: AIConversationTurn[], maxTurns = 12): AIConversationTurn[] {
  const cleaned = (Array.isArray(history) ? history : [])
    .filter((t) => t && typeof t.text === 'string' && t.text.trim().length > 0)
    .slice(-maxTurns);
  return cleaned.map((t) => ({
    role: t.role === 'assistant' ? 'assistant' : 'user',
    text: t.text.trim()
  }));
}

export async function callSingleAIProvider(
  provider: AIProviderConfig,
  systemInstruction: string,
  history: AIConversationTurn[],
  userMessage: string,
  options?: { jsonMode?: boolean; timeoutMs?: number }
): Promise<string> {
  const timeoutMs = options?.timeoutMs ?? 25000;
  const cleanHistory = normalizeConversationHistory(history, 12);

  if (provider.provider === 'gemini') {
    const ai = new GoogleGenAI({
      apiKey: provider.apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });

    const contents = [
      ...cleanHistory.map((turn) => ({
        role: turn.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: turn.text }]
      })),
      {
        role: 'user',
        parts: [{ text: userMessage }]
      }
    ];

    const modelName = (provider.model || 'gemini-4-hydrogen').trim();
    const response = await ai.models.generateContent({
      model: modelName,
      contents,
      config: {
        systemInstruction,
        ...(options?.jsonMode ? { responseMimeType: 'application/json' } : {})
      }
    });

    const text = typeof response?.text === 'string' ? response.text.trim() : '';
    if (!text) {
      throw new Error(`Empty response from Gemini model ${modelName}`);
    }
    return text;
  }

  const endpoint = resolveProviderEndpoint(provider.provider, provider.baseUrl);
  if (!endpoint || !isValidExternalAiBaseUrl(endpoint)) {
    throw new Error(`Invalid API endpoint for provider ${provider.name}`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const messages = [
      { role: 'system', content: systemInstruction },
      ...cleanHistory.map((t) => ({
        role: t.role === 'assistant' ? 'assistant' : 'user',
        content: t.text
      })),
      { role: 'user', content: userMessage }
    ];

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`
      },
      body: JSON.stringify({
        model: provider.model || DEFAULT_AI_PROVIDER_MODELS[provider.provider],
        messages
      }),
      signal: controller.signal
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${errBody.slice(0, 200) || res.statusText}`);
    }

    const data: any = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    const text = typeof content === 'string' ? content.trim() : '';
    if (!text) {
      throw new Error(`Empty response from ${provider.name}`);
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export function getProviderModelChain(provider: AIProviderConfig): string[] {
  const primary = String(provider.model || DEFAULT_AI_PROVIDER_MODELS[provider.provider] || '').trim();
  const explicitFallbacks = Array.isArray(provider.fallbackModels)
    ? provider.fallbackModels.map((m) => String(m || '').trim()).filter(Boolean)
    : [];

  const list: string[] = [];
  if (primary) list.push(primary);
  for (const fb of explicitFallbacks) {
    if (!list.includes(fb)) list.push(fb);
  }

  // If Xkiro AI uses a :free model without explicit fallbackModels, fail over across default Xkiro free models automatically
  if (provider.provider === 'xkiro' && explicitFallbacks.length === 0 && (primary.toLowerCase().includes(':free') || !primary)) {
    for (const preset of DEFAULT_XKIRO_FREE_MODELS) {
      if (!list.includes(preset)) list.push(preset);
    }
  }

  return list.length > 0 ? list : [DEFAULT_AI_PROVIDER_MODELS[provider.provider]];
}

export function getActiveConfirmedProviders(aiConfig?: AIConfig | null): AIProviderConfig[] {
  const configured = Array.isArray(aiConfig?.providers)
    ? aiConfig!.providers
        .filter((p) => p && p.enabled !== false && p.confirmed === true && Boolean(p.apiKey?.trim()))
        .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
    : [];

  if (configured.length > 0) {
    return configured;
  }

  const envKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (envKey && !envKey.includes('MY_GEMINI_API_KEY')) {
    return [
      {
        id: 'env_gemini',
        name: 'Default Gemini',
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        apiKey: envKey,
        enabled: true,
        confirmed: true,
        priority: 1
      }
    ];
  }

  return [];
}

export interface AIExecutionDeps {
  callProvider?: typeof callSingleAIProvider;
  onProviderStatus?: (providerId: string, status: { ok: boolean; error?: string }) => Promise<void> | void;
  botUsername?: string;
  botTitle?: string;
  chatType?: 'private' | 'group';
  memoryEntries?: AIMemoryEntry[];
  totalRetainedMemory?: number;
  memoryRetentionDays?: number;
}

export async function runAIAgentWithFailover(params: {
  aiConfig: AIConfig;
  user: AIUserProfile;
  userMessage: string;
  history: AIConversationTurn[];
  items: ItemRecord[];
  deps?: AIExecutionDeps;
}): Promise<AIAgentTurnResult> {
  const { aiConfig, user, userMessage, history, items, deps } = params;

  if (!user.isAdmin && isExplicitAdminPrivilegeRequest(userMessage)) {
    return {
      ok: true,
      reply: buildNonAdminRefusalMessage(userMessage),
      action: { type: 'none' },
      failoverAttempts: 0
    };
  }

  if (isNaturalCloseAISessionIntent(userMessage)) {
    return {
      ok: true,
      reply: '🤖 AI session closed.',
      action: { type: 'close_session' },
      failoverAttempts: 0
    };
  }

  const candidates = getActiveConfirmedProviders(aiConfig);
  if (candidates.length === 0) {
    return {
      ok: false,
      reply: 'No active AI provider is currently configured.',
      action: { type: 'none' },
      failoverAttempts: 0,
      error: 'NO_ACTIVE_PROVIDER'
    };
  }

  const systemInstruction = buildSystemInstruction(aiConfig, user, items, {
    botUsername: deps?.botUsername,
    botTitle: deps?.botTitle,
    chatType: deps?.chatType,
    memoryEntries: deps?.memoryEntries,
    totalRetainedMemory: deps?.totalRetainedMemory,
    memoryRetentionDays: deps?.memoryRetentionDays
  });
  const invoke = deps?.callProvider || callSingleAIProvider;

  let attempts = 0;
  let lastErrorMsg = '';

  for (const provider of candidates) {
    const modelChain = getProviderModelChain(provider);
    for (const modelId of modelChain) {
      attempts++;
      try {
        const providerAttempt: AIProviderConfig = { ...provider, model: modelId };
        const rawText = await invoke(providerAttempt, systemInstruction, history, userMessage, { jsonMode: true });
        const parsed = parseAIJsonPayload(rawText);

        // Strict server-side RBAC check before returning any privileged action
        const isAdminAction = parsed.action.type.startsWith('admin_');
        if (isAdminAction && !user.isAdmin) {
          await deps?.onProviderStatus?.(provider.id, { ok: true });
          return {
            ok: true,
            reply: buildNonAdminRefusalMessage(userMessage),
            action: { type: 'none' },
            providerUsed: `${provider.name} (${modelId})`,
            failoverAttempts: attempts
          };
        }

        await deps?.onProviderStatus?.(provider.id, { ok: true });
        return {
          ok: true,
          reply: parsed.reply || 'How can I assist you?',
          action: parsed.action,
          providerUsed: `${provider.name} (${modelId})`,
          failoverAttempts: attempts
        };
      } catch (err: any) {
        lastErrorMsg = err?.message || String(err) || 'Provider request failed';
        console.warn(`[AI Failover] Provider "${provider.name}" (${provider.provider} / ${modelId}) failed:`, lastErrorMsg);
        await deps?.onProviderStatus?.(provider.id, { ok: false, error: `${modelId}: ${lastErrorMsg}`.slice(0, 200) });
        continue;
      }
    }
  }

  return {
    ok: false,
    reply: 'All configured AI providers are temporarily unavailable right now. Please try again in a moment.',
    action: { type: 'none' },
    failoverAttempts: attempts,
    error: lastErrorMsg
  };
}
