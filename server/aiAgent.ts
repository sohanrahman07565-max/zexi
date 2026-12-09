import { FunctionDeclaration, GoogleGenAI, Type } from '@google/genai';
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
  | 'admin_start_add'
  | 'setup_help';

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

export interface AIToolExecutionResult {
  ok: boolean;
  data: Record<string, any>;
  actionEffect?: AIAgentAction;
  naturalSummary?: string;
  stopAfterTool?: boolean;
}

export type AIToolExecutor = (
  toolName: AIAgentActionType | string,
  args: Record<string, any>
) => Promise<AIToolExecutionResult>;

export interface AIAgentTurnResult {
  ok: boolean;
  reply: string;
  action: AIAgentAction;
  providerUsed?: string;
  failoverAttempts: number;
  toolExecuted?: boolean;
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

const MATCH_STOP_WORDS = new Set([
  'the', 'a', 'an', 'for', 'and', 'or', 'of', 'in', 'on', 'to', 'by', 'with', 'from',
  'get', 'send', 'give', 'show', 'need', 'want', 'find', 'fetch', 'download', 'open',
  'file', 'files', 'link', 'links', 'item', 'items', 'please', 'pls', 'plz', 'bot',
  'me', 'my', 'this', 'that', 'setup', 'video', 'tutorial', 'guide', 'how', 'install',
  'dao', 'daw', 'deo', 'den', 'din', 'de', 'koro', 'korun', 'chai', 'lagbe',
  'দাও', 'দিন', 'দে', 'করো', 'করুন', 'ফাইল', 'লিংক', 'লিঙ্ক', 'আইটেম', 'ভিডিও', 'সেটআপ', 'চাই', 'লাগবে'
]);

const STRICT_EDITION_QUALIFIERS = new Set([
  'max', 'lite', 'mini', 'pro', 'plus', 'ultra', 'beta', 'alpha', 'demo', 'trial',
  'global', 'ind', 'india', 'bd', 'vn', 'tw', 'kr', 'id', 'th', 'mena',
  '32bit', '64bit', 'x86', 'x64', 'arm64', 'armeabi', 'ios', 'pc', 'windows', 'mac'
]);

const GENERAL_VARIANT_QUALIFIERS = new Set([
  'vip', 'free', 'paid', 'mod', 'modded', 'cracked', 'premium', 'safe', 'brutal',
  'injector', 'panel', 'obb', 'script', 'config', 'bypass', 'antiban', 'headshot',
  'aimbot', 'esp', 'root', 'nonroot', 'noroot', 'apk', 'zip', 'exe', 'ipa', 'v1', 'v2', 'v3'
]);

function normalizeMatchTokens(raw: string): string[] {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/\bset[\s-]+up\b/gi, 'setup')
    .replace(/['"`’()[\]{}<>:;,!?/\\|+=_*~@#$%^&]+/g, ' ')
    .replace(/\.(?=\s|$)|(?<=\s|^)\./g, ' ');
  return cleaned
    .split(/[\s\-_]+/)
    .map((t) => t.replace(/^\.+|\.+$/g, '').trim())
    .filter((t) => t.length >= 2 && !MATCH_STOP_WORDS.has(t));
}

function isVersionOrObQualifier(tok: string): boolean {
  return /^(?:v\d+(?:\.\d+)*|ob\d+|\d+\.\d+(?:\.\d+)*|32bit|64bit)$/i.test(tok);
}

function extractStrictQualifiers(tokens: string[]): string[] {
  const out: string[] = [];
  for (const t of tokens) {
    if (STRICT_EDITION_QUALIFIERS.has(t) || isVersionOrObQualifier(t)) {
      if (!out.includes(t)) out.push(t);
    }
  }
  return out;
}

function extractAllQualifiers(tokens: string[]): string[] {
  const out: string[] = [];
  for (const t of tokens) {
    if (STRICT_EDITION_QUALIFIERS.has(t) || GENERAL_VARIANT_QUALIFIERS.has(t) || isVersionOrObQualifier(t)) {
      if (!out.includes(t)) out.push(t);
    }
  }
  return out;
}

export function findStrictMatchingItemForAI(
  allItems: ItemRecord[],
  params: { itemId?: string; query?: string; userText?: string }
): ItemRecord | undefined {
  const active = allItems.filter((i) => i.status !== 'disabled');
  if (active.length === 0) return undefined;

  const queryRaw = String(params.query || '').trim();
  const userRaw = String(params.userText || '').trim();
  const queryLower = queryRaw.toLowerCase();

  const queryTokens = normalizeMatchTokens(queryRaw);
  const userTokens = normalizeMatchTokens(userRaw);

  // Use userText qualifiers as a strict guard if userText explicitly mentions an edition (e.g., "Free Fire MAX")
  // even if the LLM emitted query="Free Fire" or guessed an itemId without MAX.
  const effectiveTokens = queryTokens.length > 0 ? queryTokens : userTokens;
  if (effectiveTokens.length === 0 && !params.itemId) return undefined;

  const requestedQualifiers = Array.from(
    new Set([...extractAllQualifiers(queryTokens), ...extractAllQualifiers(userTokens)])
  );
  const requestedStrictEditions = Array.from(
    new Set([...extractStrictQualifiers(queryTokens), ...extractStrictQualifiers(userTokens)])
  );

  const buildCandidateMeta = (item: ItemRecord) => {
    const exactLabels = [
      item.name,
      item.fileName || '',
      ...(Array.isArray(item.triggers) ? item.triggers : [])
    ]
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean);

    const tokenList = Array.from(
      new Set([
        ...normalizeMatchTokens(item.name),
        ...normalizeMatchTokens(item.fileName || ''),
        ...(Array.isArray(item.triggers) ? item.triggers.flatMap((t) => normalizeMatchTokens(t)) : [])
      ])
    );
    const tokenSet = new Set(tokenList);
    const strictEditions = extractStrictQualifiers(tokenList);
    return { item, exactLabels, tokenList, tokenSet, strictEditions };
  };

  const isQualifierCompatible = (meta: ReturnType<typeof buildCandidateMeta>): boolean => {
    // 1. Every requested qualifier/edition (e.g., MAX, Lite, VIP, OB48, 64bit) MUST exist on candidate
    for (const q of requestedQualifiers) {
      if (!meta.tokenSet.has(q)) return false;
    }
    // 2. If the user named tokens (e.g., "Free Fire"), reject candidates carrying an unrequested strict edition (e.g., "MAX", "Lite")
    if (effectiveTokens.length > 0) {
      for (const ed of meta.strictEditions) {
        if (!requestedStrictEditions.includes(ed) && !requestedQualifiers.includes(ed)) {
          return false;
        }
      }
    }
    return true;
  };

  const metas = active.map(buildCandidateMeta);

  // Check explicit itemId first, but enforce qualifier & token sanity so hallucinated LLM itemIds are rejected
  if (params.itemId) {
    const byIdMeta = metas.find((m) => m.item.id === params.itemId);
    if (byIdMeta && isQualifierCompatible(byIdMeta)) {
      if (effectiveTokens.length === 0) {
        return byIdMeta.item;
      }
      const matchedTokens = effectiveTokens.filter((t) => byIdMeta.tokenSet.has(t));
      if (matchedTokens.length === effectiveTokens.length) {
        return byIdMeta.item;
      }
    }
  }

  if (effectiveTokens.length === 0) return undefined;

  const compatibleMetas = metas.filter(isQualifierCompatible);
  if (compatibleMetas.length === 0) return undefined;

  // 1. Exact string match on name / fileName / trigger
  if (queryLower) {
    const exactMatch = compatibleMetas.find((m) => m.exactLabels.includes(queryLower));
    if (exactMatch) return exactMatch.item;
  }

  // 2. Exact full token-set match (order-independent, same tokens without extra tokens)
  const exactTokenMatch = compatibleMetas.find((m) => {
    const nameTokens = normalizeMatchTokens(m.item.name);
    if (nameTokens.length > 0 && nameTokens.length === effectiveTokens.length && effectiveTokens.every((t) => nameTokens.includes(t))) {
      return true;
    }
    return (Array.isArray(m.item.triggers) ? m.item.triggers : []).some((trig) => {
      const tt = normalizeMatchTokens(trig);
      return tt.length > 0 && tt.length === effectiveTokens.length && effectiveTokens.every((t) => tt.includes(t));
    });
  });
  if (exactTokenMatch) return exactTokenMatch.item;

  // 3. Complete token coverage (every query token appears as a real token in candidate; prefer fewest extra tokens)
  const scored: Array<{ meta: ReturnType<typeof buildCandidateMeta>; extraTokens: number; exactSubstring: boolean }> = [];
  for (const m of compatibleMetas) {
    const matchedCount = effectiveTokens.filter((t) => m.tokenSet.has(t)).length;
    if (matchedCount < effectiveTokens.length) continue;

    const nameTokens = normalizeMatchTokens(m.item.name);
    const extraTokens = Math.max(0, nameTokens.length - effectiveTokens.length);
    const exactSubstring = Boolean(queryLower && m.exactLabels.some((lbl) => lbl.includes(queryLower)));
    scored.push({ meta: m, extraTokens, exactSubstring });
  }

  if (scored.length === 0) return undefined;

  scored.sort((a, b) => {
    if (a.exactSubstring !== b.exactSubstring) return a.exactSubstring ? -1 : 1;
    if (a.extraTokens !== b.extraTokens) return a.extraTokens - b.extraTokens;
    return a.meta.tokenList.length - b.meta.tokenList.length;
  });

  return scored[0].meta.item;
}

export type RequestedMediaType = 'video' | 'apk' | 'archive' | 'audio' | 'photo' | 'link' | null;

export function stripReplyContextHeader(userText?: string): string {
  const raw = String(userText || '').trim();
  const match = raw.match(/^\[Replying to earlier message:[^\n]*\]\s*\n([\s\S]*)$/i);
  return match ? match[1].trim() : raw;
}

export function detectRequestedMediaType(text?: string): RequestedMediaType {
  const clean = stripReplyContextHeader(text).trim();
  if (!clean) return null;
  if (/(?:\b(?:videos?|vid|mp4|mkv|avi|mov|webm|tutorial\s+video|set[\s-]*up\s+videos?|setup\s+vid(?:eo)?)\b|ভিডিও)/iu.test(clean)) {
    return 'video';
  }
  if (/(?:\b(?:apks?|android\s+app)\b|এপিকে)/iu.test(clean)) {
    return 'apk';
  }
  if (/\b(?:zip|rar|7z|obb|archive)\b/i.test(clean)) {
    return 'archive';
  }
  if (/(?:\b(?:audio|mp3|voice|song|music)\b|অডিও)/iu.test(clean)) {
    return 'audio';
  }
  if (/(?:\b(?:photo|image|pic|picture|png|jpg|jpeg|screenshot)\b|ছবি)/iu.test(clean)) {
    return 'photo';
  }
  return null;
}

export function getItemMediaMetadata(item: ItemRecord): {
  fileName: string;
  fileExtension: string;
  mediaKind: string;
  isVideo: boolean;
  hasSetupVideo: boolean;
} {
  const hasSetupVideo = Boolean(item.hasSetupVideo === true && String(item.setupVideoUrl || '').trim().length > 0);
  if (item.isTextOnly || item.fileEnabled === false) {
    return {
      fileName: String(item.fileName || '').trim(),
      fileExtension: '',
      mediaKind: 'text',
      isVideo: hasSetupVideo,
      hasSetupVideo
    };
  }
  if (item.type === 'link') {
    const urlStr = String(item.url || '').toLowerCase();
    const looksLikeVideoLink = /\.(?:mp4|mkv|mov|webm|m3u8)(?:\?|#|$)|youtube\.com|youtu\.be|vimeo\.com/i.test(urlStr);
    return {
      fileName: String(item.fileName || '').trim(),
      fileExtension: '',
      mediaKind: looksLikeVideoLink ? 'video_link' : 'link',
      isVideo: hasSetupVideo || looksLikeVideoLink,
      hasSetupVideo
    };
  }

  const candidateFiles = [
    ...(Array.isArray(item.files) ? item.files : []),
    ...(item.fileName || item.mimeType || item.fileType
      ? [{ fileName: item.fileName, mimeType: item.mimeType, fileType: item.fileType }]
      : [])
  ];

  let resolvedFileName = String(item.fileName || '').trim();
  let ext = '';
  let hasVideoFile = false;
  let hasAudioFile = false;
  let hasPhotoFile = false;

  for (const f of candidateFiles) {
    const fn = String((f as any)?.fileName || '').trim();
    if (!resolvedFileName && fn) resolvedFileName = fn;
    const extMatch = fn.toLowerCase().match(/\.([a-z0-9]{2,8})$/);
    if (extMatch && !ext) ext = extMatch[1];
    const mt = String((f as any)?.mediaType || (f as any)?.fileType || '').toLowerCase();
    const mime = String((f as any)?.mimeType || '').toLowerCase();
    if (mt === 'video' || mt === 'animation' || mime.startsWith('video/') || /\.(?:mp4|mkv|avi|mov|webm|flv|3gp)$/i.test(fn)) {
      hasVideoFile = true;
    } else if (mt === 'audio' || mt === 'voice' || mime.startsWith('audio/') || /\.(?:mp3|ogg|wav|m4a|flac|aac)$/i.test(fn)) {
      hasAudioFile = true;
    } else if (mt === 'photo' || mime.startsWith('image/') || /\.(?:jpg|jpeg|png|webp|gif)$/i.test(fn)) {
      hasPhotoFile = true;
    }
  }

  let mediaKind = 'document';
  if (ext === 'apk') mediaKind = 'apk';
  else if (ext === 'zip' || ext === 'rar' || ext === '7z') mediaKind = 'archive';
  else if (hasVideoFile) mediaKind = 'video';
  else if (hasAudioFile) mediaKind = 'audio';
  else if (hasPhotoFile) mediaKind = 'photo';
  else if (ext) mediaKind = ext;

  return {
    fileName: resolvedFileName,
    fileExtension: ext ? `.${ext}` : '',
    mediaKind,
    isVideo: hasVideoFile || hasSetupVideo,
    hasSetupVideo
  };
}

export function checkMediaTypeCompatibility(
  item: ItemRecord,
  requestedQuery?: string,
  userText?: string
): {
  compatible: boolean;
  requestedMedia: RequestedMediaType;
  itemMedia: ReturnType<typeof getItemMediaMetadata>;
} {
  const itemMedia = getItemMediaMetadata(item);
  const requestedMedia = detectRequestedMediaType(requestedQuery) || detectRequestedMediaType(userText);

  if (requestedMedia === 'video') {
    const ok = itemMedia.isVideo || itemMedia.hasSetupVideo;
    return { compatible: ok, requestedMedia, itemMedia };
  }
  if (requestedMedia === 'audio') {
    return { compatible: itemMedia.mediaKind === 'audio', requestedMedia, itemMedia };
  }
  if (requestedMedia === 'photo') {
    return { compatible: itemMedia.mediaKind === 'photo', requestedMedia, itemMedia };
  }
  return { compatible: true, requestedMedia, itemMedia };
}

export function isConversationalFollowUpWithoutNewItemRequest(
  userText?: string,
  items: ItemRecord[] = []
): boolean {
  const clean = stripReplyContextHeader(userText).trim().toLowerCase();
  if (!clean) return false;

  // If the user explicitly named an active item's trigger or significant title token, allow normal matching
  const userTokens = normalizeMatchTokens(clean);
  if (userTokens.length > 0) {
    for (const item of items) {
      if (!item || item.status === 'disabled') continue;
      const itemTokens = new Set([
        ...normalizeMatchTokens(item.name),
        ...(Array.isArray(item.triggers) ? item.triggers.flatMap((t) => normalizeMatchTokens(t)) : [])
      ]);
      if (userTokens.some((t) => t.length >= 3 && itemTokens.has(t))) {
        return false;
      }
    }
  }

  // Acknowledgments / short reactions referencing earlier messages
  const pureAckRegex =
    /^(?:ok|okay|oke|kk|k|accha|achha|acha|thx|thanks|thank\s*you|dhonnobad|bujhsi|bujhechi|bujhlam|buji\s*nai|bujhi\s*nai|done|clicked|opened|worked|working|nice|good|cool|great|thik\s*ache|হ্যাঁ|ঠিক\s*আছে|ধন্যবাদ|ওকে|আচ্ছা|বুঝেছি|বুঝিনি|হয়েছে)[.!।\s]*$/iu;
  if (pureAckRegex.test(clean)) return true;

  // Instructions or comments about clicking/opening a previously sent link without naming any file
  const linkInstructionRegex =
    /(?:\b(?:click|tap|open|press|follow)\b.*\b(?:link|url|button|this|it|that)\b|\b(?:a|ei|oi|the|oita|eta|link)\b.*\b(?:click|tap|open)\b.*\b(?:kor(?:o|un|te|en|lam)|hobe|lagbe|parchi\s*na|hoy\s*na)\b|(?:লিংক|লিঙ্ক|এটা(?:তে)?|ওটা(?:তে)?)\s*(?:এ|তে|য়ে)?\s*(?:ক্লিক|ট্যাপ|ওপেন)\s*(?:কর(?:ো|ুন)?|হবে|লাগবে))/iu;
  if (linkInstructionRegex.test(clean)) return true;

  return false;
}

export function sanitizeHallucinatedBotLinks(params: {
  text: string;
  botUsername?: string;
  items: ItemRecord[];
  getItemPayload: (item: ItemRecord) => string;
  aiConfig?: AIConfig | null;
}): string {
  const raw = String(params.text || '');
  if (!raw) return '';

  const cleanBot = String(params.botUsername || '').replace(/^@+/, '').trim();
  const validPayloads = new Set(
    (Array.isArray(params.items) ? params.items : [])
      .filter((i) => i && i.status !== 'disabled')
      .map((i) => params.getItemPayload(i))
      .filter(Boolean)
  );
  const stripAllItemLinksToo = hasFilenameOnlyLinkInstruction(params.aiConfig);

  const isPayloadAllowed = (payload?: string): boolean => {
    if (!payload || !validPayloads.has(payload)) return false;
    return !stripAllItemLinksToo;
  };

  let out = raw;
  const escapedBot = cleanBot ? cleanBot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '[A-Za-z0-9_]+';

  // 1. Markdown links pointing to this bot (e.g. [Open Admin Panel](https://t.me/Bot?start=admin))
  const mdLinkRe = new RegExp(
    `\\[([^\\]]+)\\]\\((https?:\\/\\/(?:t\\.me|telegram\\.me)\\/${escapedBot}(?:\\?start=([A-Za-z0-9_-]+))?[^)]*)\\)`,
    'gi'
  );
  out = out.replace(mdLinkRe, (_m, label, url, payload) => {
    const cleanLabel = String(label || '').trim();
    if (payload && isPayloadAllowed(String(payload))) {
      return `${cleanLabel} (${url})`;
    }
    return cleanLabel;
  });

  // 2. HTML anchor links pointing to this bot
  const htmlLinkRe = new RegExp(
    `<a\\s+href=["'](https?:\\/\\/(?:t\\.me|telegram\\.me)\\/${escapedBot}(?:\\?start=([A-Za-z0-9_-]+))?[^"']*)["'][^>]*>(.*?)<\\/a>`,
    'gi'
  );
  out = out.replace(htmlLinkRe, (_m, url, payload, inner) => {
    const cleanInner = String(inner || '').trim();
    if (payload && isPayloadAllowed(String(payload))) {
      return `${cleanInner} (${url})`;
    }
    return cleanInner;
  });

  // 3. Bare URLs pointing to this bot (e.g. https://t.me/Bot?start=admin or invalid ?start=xxx)
  const bareUrlRe = new RegExp(
    `https?:\\/\\/(?:t\\.me|telegram\\.me)\\/${escapedBot}(?:\\?start=([A-Za-z0-9_-]+))?(?:[/?#][^\\s<>"')\\]]*)?`,
    'gi'
  );
  out = out.replace(bareUrlRe, (fullUrl, payload) => {
    if (payload && isPayloadAllowed(String(payload))) {
      return fullUrl;
    }
    return '';
  });

  return out
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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

    const modelChanged = Boolean(prev && prev.model !== model);
    const keyChanged = Boolean(prev && rawApiKey && !isMaskedPlaceholder && rawApiKey !== prev.apiKey);
    const reEnabledOrConfirmed = Boolean(
      prev &&
      prev.lastError &&
      ((raw.enabled === true && prev.enabled === false) || (raw.confirmed === true && prev.confirmed === false))
    );
    const clearErr = modelChanged || keyChanged || reEnabledOrConfirmed;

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
      isOnline: Boolean(raw.isOnline !== undefined ? raw.isOnline : prev?.isOnline),
      ...(clearErr ? {} : prev?.lastError ? { lastError: prev.lastError } : {}),
      ...(prev?.lastUsedAt ? { lastUsedAt: prev.lastUsedAt } : {}),
      ...(prev?.lastSuccessAt ? { lastSuccessAt: prev.lastSuccessAt } : {}),
      updatedAt: new Date().toISOString()
    });
  }

  // Sort by health & priority so active/online healthy keys stay at top, and keep at most one Online active badge
  const isHealthyActive = (p: AIProviderConfig) =>
    p.enabled !== false && p.confirmed === true && Boolean(p.apiKey?.trim()) && !p.lastError;

  result.sort((a, b) => {
    const aPri = a.priority ?? 999;
    const bPri = b.priority ?? 999;
    if (aPri !== bPri) return aPri - bPri;
    const aHealthy = isHealthyActive(a);
    const bHealthy = isHealthyActive(b);
    if (aHealthy !== bHealthy) return aHealthy ? -1 : 1;
    return 0;
  });

  // Ensure exact #1 healthy active provider has isOnline: true and all others have isOnline: false
  let assignedOnline = false;
  const normalized = result.map((p, idx) => {
    const healthy = isHealthyActive(p);
    if (healthy && !assignedOnline) {
      assignedOnline = true;
      return { ...p, priority: idx + 1, isOnline: true };
    }
    return { ...p, priority: idx + 1, isOnline: false };
  });

  return normalized;
}

export function promoteAndReorderProviders(
  providers: AIProviderConfig[],
  providerId: string,
  status: { ok: boolean; error?: string },
  nowIso: string = new Date().toISOString()
): { providers: AIProviderConfig[]; changed: boolean } {
  const list = Array.isArray(providers) ? providers.map((p) => ({ ...p })) : [];
  const targetIdx = list.findIndex((p) => p.id === providerId);
  if (targetIdx < 0) {
    return { providers: list, changed: false };
  }

  const prevSnapshot = JSON.stringify(
    list.map((p) => ({ id: p.id, priority: p.priority, isOnline: Boolean(p.isOnline), lastError: p.lastError || '' }))
  );

  const isConfirmedEnabled = (p: AIProviderConfig) =>
    p.enabled !== false && p.confirmed === true && Boolean(p.apiKey?.trim());

  const updated = list.map((p) => {
    if (p.id !== providerId) {
      return status.ok ? { ...p, isOnline: false } : p;
    }
    if (status.ok) {
      return {
        ...p,
        isOnline: true,
        lastError: undefined,
        lastUsedAt: nowIso,
        lastSuccessAt: nowIso,
        updatedAt: nowIso
      };
    }
    return {
      ...p,
      isOnline: false,
      lastError: String(status.error || 'Provider request failed').slice(0, 200),
      updatedAt: nowIso
    };
  });

  // Partition into strict display/failover buckets:
  // If status.ok:
  //   1) Winning active provider (`providerId`) ALWAYS goes to #1 (Online)
  //   2) Other healthy confirmed & enabled providers (sorted by prior priority)
  //   3) Errored confirmed & enabled providers (moved down)
  //   4) Disabled / unconfirmed providers
  // If !status.ok:
  //   1) Currently online healthy provider (if any)
  //   2) Other healthy confirmed & enabled providers
  //   3) Errored confirmed & enabled providers (failed `providerId` moved below other standby/errored keys)
  //   4) Disabled / unconfirmed providers
  const sorted = updated.sort((a, b) => {
    if (status.ok) {
      if (a.id === providerId && b.id !== providerId) return -1;
      if (b.id === providerId && a.id !== providerId) return 1;
    }

    const aReady = isConfirmedEnabled(a);
    const bReady = isConfirmedEnabled(b);
    if (aReady !== bReady) return aReady ? -1 : 1;

    if (aReady && bReady) {
      const aErr = Boolean(a.lastError);
      const bErr = Boolean(b.lastError);
      if (aErr !== bErr) return aErr ? 1 : -1;

      if (!status.ok && aErr && bErr) {
        if (a.id === providerId && b.id !== providerId) return 1;
        if (b.id === providerId && a.id !== providerId) return -1;
      }

      const aOnline = Boolean(a.isOnline);
      const bOnline = Boolean(b.isOnline);
      if (aOnline !== bOnline) return aOnline ? -1 : 1;
    }

    return (a.priority ?? 999) - (b.priority ?? 999);
  });

  const reindexed = sorted.map((p, idx) => ({
    ...p,
    priority: idx + 1,
    isOnline: status.ok ? p.id === providerId : Boolean(p.isOnline && isConfirmedEnabled(p) && !p.lastError)
  }));

  const nextSnapshot = JSON.stringify(
    reindexed.map((p) => ({ id: p.id, priority: p.priority, isOnline: Boolean(p.isOnline), lastError: p.lastError || '' }))
  );

  return {
    providers: reindexed,
    changed: prevSnapshot !== nextSnapshot
  };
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
    mode?: 'tools' | 'json';
  }
): string {
  const mode = options?.mode === 'json' ? 'json' : 'tools';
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
    .map((i) => {
      const meta = getItemMediaMetadata(i);
      return {
        id: i.id,
        name: i.name,
        ...(meta.fileName ? { fileName: meta.fileName } : {}),
        ...(meta.fileExtension ? { fileExtension: meta.fileExtension } : {}),
        mediaKind: meta.mediaKind,
        type: i.isTextOnly ? 'text' : i.type,
        triggers: Array.isArray(i.triggers) ? i.triggers.slice(0, 6) : [],
        maintenance: Boolean(i.maintenance),
        hasSetupVideo: meta.hasSetupVideo,
        ...(user.isAdmin
          ? {
              status: i.status || 'active',
              retentionType: i.retentionType || 'permanent',
              retentionDays: i.retentionDays,
              createdAt: i.createdAt,
              expiresAt: i.expiresAt
            }
          : {})
      };
    });

  const roleRules = user.isAdmin
    ? [
        `The current user is an AUTHORIZED ADMIN with FULL bot management privileges.`,
        `You HAVE direct built-in ability right inside this chat to execute management actions AND initiate file/link/text uploads into persistent storage.`,
        `You MUST execute any requested action cleanly using the JSON action schema:`,
        `- "admin_start_add": IMMEDIATELY open/start the interactive upload capture prompt in this chat whenever the user wants to add or upload a file, APK, document, link, or text response (e.g., "add a file", "upload file", "Ekta file add korte hobe", "ফাইল অ্যাড করতে হবে", or confirmations like "daw"/"ok"/"yes" after discussing adding something). Set "valueString" to "file", "link", "text", or "any". Prompt them briefly to send the file/content right here. NEVER say you cannot upload files or tell them to message @${cleanBot || 'this_bot'} separately!`,
        `- "setup_help": Route any setup or installation request cleanly (see Setup & Installation Intent Rule below). Never invent ?start=admin or ?start=setup links!`,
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
        `You may chat naturally, help them find and retrieve available files/links/texts using "deliver_item" or "list_items", route item setup tutorial requests using "setup_help", answer about THEIR OWN retained past activity shown in Persistent AI Memory (never other users' or restricted activity), or close their /ai session with "close_session".`,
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
    `STRICT File Matching, Media-Type Awareness & No-Hallucination Link Rules:`,
    `- NEVER invent, guess, or write ANY https://t.me/... deep link in "reply" (especially NEVER fabricate ?start=admin, ?start=setup, ?start=more, or guessed item links).`,
    `- Match file/item requests STRICTLY by exact name and edition/variant qualifiers. For example, "Free Fire MAX" and "Free Fire" are DIFFERENT titles — NEVER substitute "Free Fire" for "Free Fire MAX" (or vice versa), and NEVER substitute "Lite", "Pro", "VIP", "64bit", "32bit", or unrelated files.`,
    `- MEDIA-TYPE STRICTNESS (CRITICAL): Always inspect each catalog item's "mediaKind", "fileName", "fileExtension", and "hasSetupVideo" before calling "deliver_item" or "setup_help". If the user explicitly asks for a **video** or **setup video** (e.g., "Shizuku Set-up video"), and the catalog only contains an ".apk"/document with "hasSetupVideo: false" and "mediaKind" != "video", NEVER deliver the ".apk" file! Instead, inform the user clearly in their language that no setup video is stored right now (and mention the available APK file if they want it).`,
    `- NO FOLLOW-UP RE-TRIGGERING: If the user sends a conversational follow-up, reaction, acknowledgment, or link click instruction referencing an earlier message (e.g., "A link a click koro", "Okay", "Thanks", "Buji nai", "Done") without requesting a new file, respond naturally in conversation — NEVER re-call "deliver_item" to resend the previous file.`,
    `- When the user asks for an item that EXISTS in the Catalog (matching exact edition/variant AND requested media type), set action.type to "deliver_item" with exact "itemId" and "query".`,
    `- When the user asks for a file that is NOT in the Catalog, set action.type to "deliver_item", put the requested name in "query", leave "itemId" empty, and state clearly that the requested file was not found.`,
    hasFilenameOnlyLinkInstruction(aiConfig)
      ? `- FILE LINK FORMAT OVERRIDE ACTIVE: Administrator instructions require putting the link ONLY on the clickable file name without any separate URL line below. Keep "reply" as a short natural phrase (or just the file name) with zero URLs.`
      : `- Strictly follow any link or formatting rules inside Administrator Custom AI Instructions.`,
    ``,
    `Setup & Installation Intent Rule:`,
    `- Whenever the user asks about "setup", setup video, or how to configure/install:`,
    `  1) Item Setup ("<item> setup", "setup video", "how to setup <item>", "install guide"): check whether that item actually has "hasSetupVideo: true" in the Catalog. If yes, call "setup_help" with "valueString" = "item_setup" and exact "itemId" + "query". If "hasSetupVideo: false", DO NOT substitute the APK file — tell the user naturally that no setup video exists for it (and mention the main APK/file if stored).`,
    `  2) Bot / Panel / Channel Setup ("setup", "bot setup", "how to setup bot", "setup channel"): set action.type to "setup_help", "valueString" to "bot_setup" (no itemId).`,
    `  NEVER confuse "setup" with unrelated file delivery or extraction actions, and NEVER invent deep links.`,
    ``,
    `Catalog (${activeItems.length} entries currently stored in DATA_DIR):`,
    JSON.stringify(activeItems),
    ``,
    mode === 'tools'
      ? [
          `Output & Real Tool Execution Rules (CRITICAL):`,
          `- ALWAYS reply in clean, natural human language matching the user's language (without repeating their name on every turn and with zero invented URLs).`,
          `- NEVER output raw JSON, tool schemas, JSON code blocks, or {"reply": ..., "action": ...} objects to the user.`,
          `- To verify/deliver a stored file or link, list stored files, open setup tutorials, query AI memory, close the session, or run an authorized management task, ALWAYS invoke the matching real tool function first — only report/deliver items confirmed to exist in DATA_DIR by the tool.`,
          `- If a file/item tool returns found=false, politely tell the user in natural language that the requested item is not added/available in the bot.`
        ].join('\n')
      : [
          `Output MUST be valid JSON (no markdown code fences) with this exact shape:`,
          `{`,
          `  "reply": "Your direct, natural message in the user's language (without repeating their name and with zero invented URLs)",`,
          `  "action": {`,
          `    "type": "none" | "deliver_item" | "list_items" | "setup_help" | "close_session" | "query_memory" | "admin_start_add" | "admin_toggle_item" | "admin_maintenance_item" | "admin_set_maintenance_mode" | "admin_stats" | "admin_ban_users" | "admin_unban_users" | "admin_ban_info" | "admin_list_files" | "admin_broadcast" | "admin_update_settings",`,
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
          `    "valueString": "optional mode string e.g. file | link | text | any | item_setup | bot_setup"`,
          `  }`,
          `}`
        ].join('\n')
  ]
    .filter(Boolean)
    .join('\n');
}

const VALID_AI_ACTION_TYPES = new Set<AIAgentActionType>([
  'none',
  'deliver_item',
  'list_items',
  'setup_help',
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

const TOOL_NAME_TO_ACTION_TYPE: Record<string, AIAgentActionType> = {
  search_or_deliver_item: 'deliver_item',
  deliver_item: 'deliver_item',
  get_file: 'deliver_item',
  fetch_file: 'deliver_item',
  list_stored_items: 'list_items',
  list_items: 'list_items',
  setup_help: 'setup_help',
  get_setup_help: 'setup_help',
  close_ai_session: 'close_session',
  close_session: 'close_session',
  query_ai_memory: 'query_memory',
  query_memory: 'query_memory',
  admin_start_add: 'admin_start_add',
  admin_get_stats: 'admin_stats',
  admin_stats: 'admin_stats',
  admin_toggle_item: 'admin_toggle_item',
  admin_maintenance_item: 'admin_maintenance_item',
  admin_set_maintenance_mode: 'admin_set_maintenance_mode',
  admin_ban_users: 'admin_ban_users',
  admin_unban_users: 'admin_unban_users',
  admin_ban_info: 'admin_ban_info',
  admin_list_files: 'admin_list_files',
  admin_broadcast: 'admin_broadcast',
  admin_update_settings: 'admin_update_settings'
};

export function normalizeToolAction(toolName: string, rawArgs: Record<string, any> = {}): AIAgentAction {
  const mappedType = TOOL_NAME_TO_ACTION_TYPE[String(toolName || '').trim()] ||
    (VALID_AI_ACTION_TYPES.has(toolName as AIAgentActionType) ? (toolName as AIAgentActionType) : 'none');

  const userIds = Array.isArray(rawArgs.userIds)
    ? rawArgs.userIds.map((id: any) => String(id || '').trim()).filter(Boolean).slice(0, 50)
    : undefined;
  const rawCategory = String(rawArgs.memoryCategory || rawArgs.category || '').trim();
  const memoryCategory: AIMemoryCategory | 'all' | undefined =
    rawCategory === 'all' ||
    rawCategory === 'user_join' ||
    rawCategory === 'file_activity' ||
    rawCategory === 'ai_chat' ||
    rawCategory === 'admin_login' ||
    rawCategory === 'admin_action'
      ? rawCategory
      : undefined;

  const valueStr = String(rawArgs.valueString ?? rawArgs.mode ?? '').trim();
  return {
    type: mappedType,
    ...(rawArgs.itemId ? { itemId: String(rawArgs.itemId).trim() } : {}),
    ...(rawArgs.query ? { query: String(rawArgs.query).trim() } : {}),
    ...(memoryCategory ? { memoryCategory } : {}),
    ...(rawArgs.enabled !== undefined ? { enabled: Boolean(rawArgs.enabled) } : {}),
    ...(userIds && userIds.length > 0 ? { userIds } : {}),
    ...(rawArgs.targetUserId ? { targetUserId: String(rawArgs.targetUserId).trim() } : {}),
    ...(rawArgs.reason ? { reason: String(rawArgs.reason).trim().slice(0, 300) } : {}),
    ...(rawArgs.duration ? { duration: String(rawArgs.duration).trim().slice(0, 32) } : {}),
    ...(rawArgs.message ? { message: String(rawArgs.message).trim().slice(0, 4000) } : {}),
    ...(rawArgs.pin !== undefined ? { pin: Boolean(rawArgs.pin) } : {}),
    ...(rawArgs.settingKey ? { settingKey: String(rawArgs.settingKey).trim() } : {}),
    ...(Number.isFinite(Number(rawArgs.valueNumber)) ? { valueNumber: Number(rawArgs.valueNumber) } : {}),
    ...(valueStr ? { valueString: valueStr } : {})
  };
}

function getGeminiFunctionDeclarations(isAdmin: boolean): FunctionDeclaration[] {
  const baseTools: FunctionDeclaration[] = [
    {
      name: 'deliver_item',
      description:
        'Verify whether a requested file, APK, tool, link, or item exists in persistent DATA_DIR storage (strictly matching edition/variant like Free Fire MAX vs Free Fire) and prepare its real delivery link.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          itemId: { type: Type.STRING, description: 'Exact matching catalog item ID if present in catalog.' },
          query: { type: Type.STRING, description: 'Exact requested file/item name or keyword (e.g. "Free Fire MAX").' }
        },
        required: ['query']
      }
    },
    {
      name: 'list_items',
      description: 'List active files, APKs, and links actually saved in DATA_DIR storage.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Optional keyword filter.' }
        }
      }
    },
    {
      name: 'setup_help',
      description: 'Provide an item setup video/tutorial from DATA_DIR or guide bot configuration setup.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          valueString: { type: Type.STRING, description: 'Either "item_setup" or "bot_setup".' },
          itemId: { type: Type.STRING, description: 'Exact catalog item ID for item_setup.' },
          query: { type: Type.STRING, description: 'Requested item name for item_setup.' }
        },
        required: ['valueString']
      }
    },
    {
      name: 'query_memory',
      description: 'Query Persistent AI Memory activity logs stored in DATA_DIR.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          memoryCategory: {
            type: Type.STRING,
            description: 'One of: all, user_join, file_activity, ai_chat, admin_login, admin_action'
          },
          query: { type: Type.STRING, description: 'Optional search term in memory summaries.' }
        }
      }
    },
    {
      name: 'close_session',
      description: 'Close or turn off the user’s active /ai chat session.',
      parameters: {
        type: Type.OBJECT,
        properties: {}
      }
    }
  ];

  if (!isAdmin) return baseTools;

  const adminTools: FunctionDeclaration[] = [
    {
      name: 'admin_start_add',
      description:
        'Start the interactive file/link/text upload capture session right in this chat for an authorized admin.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          valueString: { type: Type.STRING, description: 'Upload mode: file, link, text, or any.' }
        }
      }
    },
    {
      name: 'admin_stats',
      description: 'Fetch live total user and stored item counts from DATA_DIR.',
      parameters: { type: Type.OBJECT, properties: {} }
    },
    {
      name: 'admin_list_files',
      description: 'Inspect stored items in DATA_DIR with status, triggers, and retention/expiry details.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Optional item filter.' }
        }
      }
    },
    {
      name: 'admin_toggle_item',
      description: 'Enable or disable an item stored in DATA_DIR.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          itemId: { type: Type.STRING },
          query: { type: Type.STRING },
          enabled: { type: Type.BOOLEAN }
        },
        required: ['enabled']
      }
    },
    {
      name: 'admin_maintenance_item',
      description: 'Enable or disable maintenance mode on a stored item.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          itemId: { type: Type.STRING },
          query: { type: Type.STRING },
          enabled: { type: Type.BOOLEAN }
        },
        required: ['enabled']
      }
    },
    {
      name: 'admin_set_maintenance_mode',
      description: 'Turn global bot maintenance mode ON or OFF.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          enabled: { type: Type.BOOLEAN }
        },
        required: ['enabled']
      }
    },
    {
      name: 'admin_ban_users',
      description: 'Ban one or more users by Telegram ID or @username.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          userIds: { type: Type.ARRAY, items: { type: Type.STRING } },
          reason: { type: Type.STRING },
          duration: { type: Type.STRING, description: 'Optional duration such as 1d, 12h, or perm.' }
        },
        required: ['userIds']
      }
    },
    {
      name: 'admin_unban_users',
      description: 'Unban one or more users by Telegram ID or @username.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          userIds: { type: Type.ARRAY, items: { type: Type.STRING } }
        },
        required: ['userIds']
      }
    },
    {
      name: 'admin_ban_info',
      description: 'Look up ban reason, status, and expiration for a user.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          targetUserId: { type: Type.STRING }
        },
        required: ['targetUserId']
      }
    },
    {
      name: 'admin_broadcast',
      description: 'Send an immediate broadcast message to all users or specific target user IDs.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          message: { type: Type.STRING },
          userIds: { type: Type.ARRAY, items: { type: Type.STRING } },
          pin: { type: Type.BOOLEAN }
        },
        required: ['message']
      }
    },
    {
      name: 'admin_update_settings',
      description: 'Update bot configuration settings saved in DATA_DIR.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          settingKey: {
            type: Type.STRING,
            description:
              'One of maintenanceMode, forceSubEnabled, autoDeleteDeliveryEnabled, deliveryTimeoutMinutes, welcomeMessageEnabled, linkDeleteEnabled, antiForwardEnabled, banEnabled, muteEnabled, autoApproveJoinRequests'
          },
          enabled: { type: Type.BOOLEAN },
          valueNumber: { type: Type.NUMBER }
        },
        required: ['settingKey']
      }
    }
  ];

  return [...baseTools, ...adminTools];
}

function toOpenAITypeName(t: Type): string {
  switch (t) {
    case Type.ARRAY:
      return 'array';
    case Type.BOOLEAN:
      return 'boolean';
    case Type.NUMBER:
    case Type.INTEGER:
      return 'number';
    case Type.OBJECT:
      return 'object';
    default:
      return 'string';
  }
}

function convertSchemaToOpenAI(schema: any): any {
  if (!schema || typeof schema !== 'object') return { type: 'object', properties: {} };
  const out: any = {
    type: toOpenAITypeName(schema.type)
  };
  if (schema.description) out.description = schema.description;
  if (schema.properties && typeof schema.properties === 'object') {
    out.properties = {};
    for (const [k, v] of Object.entries<any>(schema.properties)) {
      out.properties[k] = convertSchemaToOpenAI(v);
    }
  }
  if (schema.items) out.items = convertSchemaToOpenAI(schema.items);
  if (Array.isArray(schema.required)) out.required = schema.required;
  return out;
}

function getOpenAITools(isAdmin: boolean): any[] {
  return getGeminiFunctionDeclarations(isAdmin).map((fd) => ({
    type: 'function',
    function: {
      name: fd.name,
      description: fd.description || '',
      parameters: convertSchemaToOpenAI(fd.parameters)
    }
  }));
}

function extractBalancedJsonSpans(input: string): Array<{ start: number; end: number; raw: string }> {
  const spans: Array<{ start: number; end: number; raw: string }> = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}' && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        spans.push({ start, end: i + 1, raw: input.slice(start, i + 1) });
        start = -1;
      }
    }
  }
  return spans;
}

function tryParseLenientJsonObject(candidate: string): Record<string, any> | null {
  const trimmed = String(candidate || '').trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const p = JSON.parse(trimmed);
    return p && typeof p === 'object' && !Array.isArray(p) ? p : null;
  } catch {
    try {
      const repaired = trimmed.replace(/,\s*([}\]])/g, '$1');
      const p = JSON.parse(repaired);
      return p && typeof p === 'object' && !Array.isArray(p) ? p : null;
    } catch {
      return null;
    }
  }
}

function isActionWrapperObject(obj: Record<string, any>): boolean {
  if (!obj || typeof obj !== 'object') return false;
  if (typeof obj.reply === 'string' && ('action' in obj || 'tool' in obj || 'type' in obj || Object.keys(obj).length <= 3)) {
    return true;
  }
  if (obj.action && typeof obj.action === 'object') return true;
  if (typeof obj.type === 'string' && VALID_AI_ACTION_TYPES.has(obj.type as AIAgentActionType)) return true;
  if (typeof obj.tool === 'string' || typeof obj.function === 'string') return true;
  if (typeof obj.name === 'string' && (obj.name in TOOL_NAME_TO_ACTION_TYPE) && ('arguments' in obj || 'parameters' in obj || 'args' in obj)) {
    return true;
  }
  return false;
}

function extractActionFromObject(obj: Record<string, any>): AIAgentAction {
  if (obj.action && typeof obj.action === 'object') {
    const rawAction = obj.action as Record<string, any>;
    const rawType = String(rawAction.type || rawAction.tool || rawAction.name || 'none').trim();
    return normalizeToolAction(rawType, rawAction);
  }
  if (typeof obj.tool === 'string' || typeof obj.function === 'string' || typeof obj.name === 'string') {
    const toolName = String(obj.tool || obj.function || obj.name || '').trim();
    const args = (obj.arguments && typeof obj.arguments === 'object')
      ? obj.arguments
      : (obj.parameters && typeof obj.parameters === 'object')
      ? obj.parameters
      : (obj.args && typeof obj.args === 'object')
      ? obj.args
      : obj;
    return normalizeToolAction(toolName, args);
  }
  if (typeof obj.type === 'string' && VALID_AI_ACTION_TYPES.has(obj.type as AIAgentActionType)) {
    return normalizeToolAction(obj.type, obj);
  }
  return { type: 'none' };
}

export function sanitizeOutboundAIText(rawText: string): string {
  let out = String(rawText || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
  if (!out) return '';

  // Remove fenced JSON / tool blocks
  out = out.replace(/```(?:json|tool_call|tool|javascript|ts)?\s*([\s\S]*?)```/gi, (full, body) => {
    const parsed = tryParseLenientJsonObject(String(body || '').trim());
    if (parsed && isActionWrapperObject(parsed)) {
      return typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
    }
    if (/"(?:reply|action|itemId|tool_call|functionCall|valueString|settingKey)"/i.test(String(body || ''))) {
      return '';
    }
    return full;
  });

  // Remove any balanced action/tool JSON objects
  const spans = extractBalancedJsonSpans(out);
  if (spans.length > 0) {
    let rebuilt = '';
    let cursor = 0;
    for (const sp of spans) {
      rebuilt += out.slice(cursor, sp.start);
      const parsed = tryParseLenientJsonObject(sp.raw);
      if (parsed && isActionWrapperObject(parsed)) {
        if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
          rebuilt += parsed.reply.trim();
        }
      } else if (!/"(?:reply|action|tool_call|functionCall)"\s*:/i.test(sp.raw)) {
        rebuilt += sp.raw;
      }
      cursor = sp.end;
    }
    rebuilt += out.slice(cursor);
    out = rebuilt;
  }

  // Final guard against truncated/partial JSON tool fragments (e.g. from cut-off output)
  out = out.replace(/\{\s*"(?:reply|action|tool|function|type)"\s*:[\s\S]*$/i, '').trim();
  out = out.replace(/^```(?:json)?\s*$/gim, '').trim();

  return out.replace(/\n{3,}/g, '\n\n').trim();
}

export function parseAIJsonPayload(rawText: string, depth = 0): { reply: string; action: AIAgentAction } {
  const cleaned = String(rawText || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();
  if (!cleaned) {
    return { reply: '', action: { type: 'none' } };
  }

  let extractedAction: AIAgentAction = { type: 'none' };
  const replyPieces: string[] = [];

  const work = cleaned
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // Check whole string first
  const directObj = tryParseLenientJsonObject(work);
  if (directObj && isActionWrapperObject(directObj)) {
    const action = extractActionFromObject(directObj);
    const rawReply = typeof directObj.reply === 'string' ? directObj.reply.trim() : '';
    if (rawReply && depth < 3) {
      const inner = parseAIJsonPayload(rawReply, depth + 1);
      return {
        reply: sanitizeOutboundAIText(inner.reply),
        action: inner.action.type !== 'none' ? inner.action : action
      };
    }
    return {
      reply: sanitizeOutboundAIText(rawReply),
      action
    };
  }

  // Scan balanced JSON blocks embedded inside prose or multiple JSON objects
  const spans = extractBalancedJsonSpans(cleaned);
  let consumedAnyJson = false;
  if (spans.length > 0) {
    let cursor = 0;
    for (const sp of spans) {
      const prefix = cleaned.slice(cursor, sp.start).trim();
      if (prefix && !/^```(?:json)?$/i.test(prefix)) {
        replyPieces.push(prefix);
      }
      const parsed = tryParseLenientJsonObject(sp.raw);
      if (parsed && isActionWrapperObject(parsed)) {
        consumedAnyJson = true;
        const candidateAction = extractActionFromObject(parsed);
        if (candidateAction.type !== 'none') {
          extractedAction = candidateAction;
        }
        if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
          if (depth < 3) {
            const nested = parseAIJsonPayload(parsed.reply.trim(), depth + 1);
            if (nested.reply) replyPieces.push(nested.reply);
            if (nested.action.type !== 'none') extractedAction = nested.action;
          } else {
            replyPieces.push(sanitizeOutboundAIText(parsed.reply.trim()));
          }
        }
      } else if (/"(?:reply|action|tool|functionCall)"\s*:/i.test(sp.raw)) {
        // Broken/partial JSON fragment mentioning reply/action — drop it silently
        consumedAnyJson = true;
      } else {
        replyPieces.push(sp.raw);
      }
      cursor = sp.end;
    }
    const suffix = cleaned.slice(cursor).trim();
    if (suffix && !/^```$/i.test(suffix)) {
      replyPieces.push(suffix);
    }
  }

  if (consumedAnyJson) {
    return {
      reply: sanitizeOutboundAIText(replyPieces.join('\n').trim()),
      action: extractedAction
    };
  }

  return {
    reply: sanitizeOutboundAIText(cleaned),
    action: { type: 'none' }
  };
}

function normalizeConversationHistory(history: AIConversationTurn[], maxTurns = 12): AIConversationTurn[] {
  const cleaned = (Array.isArray(history) ? history : [])
    .filter((t) => t && typeof t.text === 'string' && t.text.trim().length > 0)
    .map((t) => ({
      role: t.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      text: t.role === 'assistant' ? sanitizeOutboundAIText(t.text) : t.text.trim()
    }))
    .filter((t) => t.text.length > 0)
    .slice(-maxTurns);
  return cleaned;
}

export function createDefaultCatalogToolExecutor(items: ItemRecord[], user: AIUserProfile): AIToolExecutor {
  return async (rawToolName: string, rawArgs: Record<string, any> = {}): Promise<AIToolExecutionResult> => {
    const action = normalizeToolAction(rawToolName, rawArgs);
    if (action.type.startsWith('admin_') && !user.isAdmin) {
      return {
        ok: false,
        data: { error: 'NOT_ALLOWED', message: buildNonAdminRefusalMessage() },
        actionEffect: { type: 'none' },
        naturalSummary: buildNonAdminRefusalMessage()
      };
    }

    if (action.type === 'deliver_item') {
      const matched = findStrictMatchingItemForAI(items, {
        itemId: action.itemId,
        query: action.query
      });
      if (!matched) {
        return {
          ok: false,
          data: {
            found: false,
            query: action.query || '',
            message: 'The requested item is not stored/available in DATA_DIR.'
          },
          actionEffect: { type: 'none' },
          naturalSummary: action.query
            ? `Sorry, "${action.query}" is not currently available in the bot.`
            : 'Sorry, the requested item was not found.'
        };
      }
      const mediaCheck = checkMediaTypeCompatibility(matched, action.query);
      if (!mediaCheck.compatible) {
        return {
          ok: false,
          data: {
            found: false,
            mediaMismatch: true,
            requestedMediaType: mediaCheck.requestedMedia,
            alternativeItemName: matched.name,
            alternativeFileName: mediaCheck.itemMedia.fileName || matched.name,
            alternativeMediaKind: mediaCheck.itemMedia.mediaKind,
            message: `No ${mediaCheck.requestedMedia} is available for "${matched.name}". Only a ${mediaCheck.itemMedia.mediaKind} file (${mediaCheck.itemMedia.fileName || matched.name}) is stored.`
          },
          actionEffect: { type: 'none' },
          naturalSummary: `No ${mediaCheck.requestedMedia} is available for ${matched.name}; only the ${mediaCheck.itemMedia.mediaKind} file (${mediaCheck.itemMedia.fileName || matched.name}) is stored.`
        };
      }
      if (mediaCheck.requestedMedia === 'video' && matched.hasSetupVideo && String(matched.setupVideoUrl || '').trim()) {
        return {
          ok: true,
          data: {
            found: true,
            itemId: matched.id,
            itemName: matched.name,
            hasSetupVideo: true
          },
          actionEffect: { type: 'setup_help', itemId: matched.id, query: matched.name, valueString: 'item_setup' },
          naturalSummary: matched.name,
          stopAfterTool: true
        };
      }
      if (matched.maintenance) {
        return {
          ok: false,
          data: {
            found: true,
            deliverable: false,
            maintenance: true,
            itemId: matched.id,
            itemName: matched.name
          },
          actionEffect: { type: 'deliver_item', itemId: matched.id, query: matched.name },
          naturalSummary: `${matched.name} is currently under maintenance.`,
          stopAfterTool: true
        };
      }
      return {
        ok: true,
        data: {
          found: true,
          deliverable: true,
          itemId: matched.id,
          itemName: matched.name,
          mediaKind: mediaCheck.itemMedia.mediaKind,
          type: matched.isTextOnly ? 'text' : matched.type
        },
        actionEffect: { type: 'deliver_item', itemId: matched.id, query: action.query || matched.name },
        naturalSummary: matched.name,
        stopAfterTool: true
      };
    }

    if (action.type === 'list_items') {
      const active = items.filter((i) => i.status !== 'disabled');
      const q = String(action.query || '').trim().toLowerCase();
      const list = q
        ? active.filter((i) => i.name.toLowerCase().includes(q) || i.triggers.some((t) => t.toLowerCase().includes(q)))
        : active;
      return {
        ok: true,
        data: {
          total: list.length,
          items: list.slice(0, 20).map((i) => ({ id: i.id, name: i.name, type: i.type, triggers: i.triggers.slice(0, 3) }))
        },
        actionEffect: { type: 'none' },
        naturalSummary:
          list.length > 0
            ? `Available items: ${list.slice(0, 12).map((i) => i.name).join(', ')}.`
            : 'There are no matching stored files available right now.'
      };
    }

    if (action.type === 'close_session') {
      return {
        ok: true,
        data: { closed: true },
        actionEffect: { type: 'close_session' },
        naturalSummary: '🤖 AI session closed.',
        stopAfterTool: true
      };
    }

    if (action.type === 'setup_help') {
      const mode = action.valueString === 'bot_setup' || (!action.itemId && !action.query) ? 'bot_setup' : 'item_setup';
      if (mode === 'item_setup') {
        const matched = findStrictMatchingItemForAI(items, { itemId: action.itemId, query: action.query });
        if (!matched) {
          return {
            ok: false,
            data: { found: false, query: action.query || '' },
            actionEffect: { type: 'none' },
            naturalSummary: 'Sorry, the requested item for setup was not found.'
          };
        }
        const hasSetup = Boolean(matched.hasSetupVideo && String(matched.setupVideoUrl || '').trim());
        return {
          ok: true,
          data: { found: true, itemId: matched.id, itemName: matched.name, hasSetupVideo: hasSetup },
          actionEffect: { type: 'setup_help', itemId: matched.id, query: matched.name, valueString: 'item_setup' },
          naturalSummary: hasSetup
            ? `Opening setup video for ${matched.name}.`
            : `${matched.name} does not have a setup video configured.`,
          stopAfterTool: hasSetup
        };
      }
      return {
        ok: true,
        data: { mode: 'bot_setup', isAdmin: user.isAdmin },
        actionEffect: { type: 'setup_help', valueString: 'bot_setup' },
        naturalSummary: user.isAdmin
          ? 'Use /add to add files, /connect or /setchannel for channels, and /more for AI & settings.'
          : 'Send a file name to get a file or its setup tutorial.'
      };
    }

    return {
      ok: true,
      data: { action: action.type },
      actionEffect: action
    };
  };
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

async function callSingleAIProviderWithTools(params: {
  provider: AIProviderConfig;
  toolSystemInstruction: string;
  jsonFallbackInstruction: string;
  history: AIConversationTurn[];
  userMessage: string;
  user: AIUserProfile;
  executeTool: AIToolExecutor;
  timeoutMs?: number;
}): Promise<{
  reply: string;
  action: AIAgentAction;
  toolExecuted: boolean;
  naturalSummary?: string;
}> {
  const { provider, toolSystemInstruction, jsonFallbackInstruction, history, userMessage, user, executeTool } = params;
  const timeoutMs = params.timeoutMs ?? 25000;
  const cleanHistory = normalizeConversationHistory(history, 12);

  let latestAction: AIAgentAction = { type: 'none' };
  let toolExecuted = false;
  let lastNaturalSummary: string | undefined;

  if (provider.provider === 'gemini') {
    const ai = new GoogleGenAI({
      apiKey: provider.apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
    const modelName = (provider.model || 'gemini-4-hydrogen').trim();
    const tools = [{ functionDeclarations: getGeminiFunctionDeclarations(user.isAdmin) }];
    const contents: any[] = [
      ...cleanHistory.map((turn) => ({
        role: turn.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: turn.text }]
      })),
      {
        role: 'user',
        parts: [{ text: userMessage }]
      }
    ];

    for (let round = 0; round < 4; round++) {
      const response = await ai.models.generateContent({
        model: modelName,
        contents,
        config: {
          systemInstruction: toolSystemInstruction,
          tools
        }
      });

      const functionCalls = response.functionCalls;
      if (!functionCalls || functionCalls.length === 0) {
        const rawText = typeof response?.text === 'string' ? response.text.trim() : '';
        const parsed = parseAIJsonPayload(rawText);
        if (parsed.action.type !== 'none') {
          if (parsed.action.type.startsWith('admin_') && !user.isAdmin) {
            return {
              reply: buildNonAdminRefusalMessage(userMessage),
              action: { type: 'none' },
              toolExecuted: false
            };
          }
          const execRes = await executeTool(parsed.action.type, parsed.action);
          toolExecuted = true;
          if (execRes.naturalSummary) lastNaturalSummary = execRes.naturalSummary;
          if (execRes.actionEffect) latestAction = execRes.actionEffect;
          const cleanReply = parsed.reply || execRes.naturalSummary || '';
          return {
            reply: cleanReply,
            action: latestAction,
            toolExecuted,
            naturalSummary: lastNaturalSummary
          };
        }
        const finalText = parsed.reply || lastNaturalSummary || '';
        if (!finalText) {
          throw new Error(`Empty response from Gemini model ${modelName}`);
        }
        return {
          reply: finalText,
          action: latestAction,
          toolExecuted,
          naturalSummary: lastNaturalSummary
        };
      }

      const previousContent = response.candidates?.[0]?.content;
      const responseParts: any[] = [];
      let stopNow = false;

      for (const fc of functionCalls) {
        const fcName = String(fc.name || '').trim();
        const fcArgs = (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, any>;

        if (fcName.startsWith('admin_') && !user.isAdmin) {
          return {
            reply: buildNonAdminRefusalMessage(userMessage),
            action: { type: 'none' },
            toolExecuted: false
          };
        }

        const toolRes = await executeTool(fcName, fcArgs);
        toolExecuted = true;
        if (toolRes.naturalSummary) lastNaturalSummary = toolRes.naturalSummary;
        if (toolRes.actionEffect) latestAction = toolRes.actionEffect;
        if (toolRes.stopAfterTool) stopNow = true;

        responseParts.push({
          functionResponse: {
            ...(fc.id ? { id: fc.id } : {}),
            name: fcName,
            response: { output: toolRes.data }
          }
        });
      }

      if (stopNow) {
        return {
          reply: lastNaturalSummary || '',
          action: latestAction,
          toolExecuted,
          naturalSummary: lastNaturalSummary
        };
      }

      if (previousContent) {
        contents.push(previousContent);
      }
      contents.push({
        role: 'user',
        parts: responseParts
      });
    }

    return {
      reply: lastNaturalSummary || 'Done.',
      action: latestAction,
      toolExecuted,
      naturalSummary: lastNaturalSummary
    };
  }

  // OpenAI-compatible tool-calling loop with clean fallback if endpoint rejects `tools`
  const endpoint = resolveProviderEndpoint(provider.provider, provider.baseUrl);
  if (!endpoint || !isValidExternalAiBaseUrl(endpoint)) {
    throw new Error(`Invalid API endpoint for provider ${provider.name}`);
  }

  const openaiTools = getOpenAITools(user.isAdmin);
  const messages: any[] = [
    { role: 'system', content: toolSystemInstruction },
    ...cleanHistory.map((t) => ({
      role: t.role === 'assistant' ? 'assistant' : 'user',
      content: t.text
    })),
    { role: 'user', content: userMessage }
  ];

  const postChat = async (bodyPayload: Record<string, any>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${provider.apiKey}`
        },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        const err = new Error(`HTTP ${res.status}: ${errBody.slice(0, 220) || res.statusText}`);
        (err as any).httpStatus = res.status;
        throw err;
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    for (let round = 0; round < 4; round++) {
      const data: any = await postChat({
        model: provider.model || DEFAULT_AI_PROVIDER_MODELS[provider.provider],
        messages,
        tools: openaiTools,
        tool_choice: 'auto'
      });

      const msg = data?.choices?.[0]?.message;
      const toolCalls: any[] = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];

      if (toolCalls.length === 0) {
        const content = typeof msg?.content === 'string' ? msg.content.trim() : '';
        const parsed = parseAIJsonPayload(content);
        if (parsed.action.type !== 'none') {
          if (parsed.action.type.startsWith('admin_') && !user.isAdmin) {
            return {
              reply: buildNonAdminRefusalMessage(userMessage),
              action: { type: 'none' },
              toolExecuted: false
            };
          }
          const execRes = await executeTool(parsed.action.type, parsed.action);
          toolExecuted = true;
          if (execRes.naturalSummary) lastNaturalSummary = execRes.naturalSummary;
          if (execRes.actionEffect) latestAction = execRes.actionEffect;
          return {
            reply: parsed.reply || execRes.naturalSummary || '',
            action: latestAction,
            toolExecuted,
            naturalSummary: lastNaturalSummary
          };
        }
        const finalText = parsed.reply || lastNaturalSummary || '';
        if (!finalText) {
          throw new Error(`Empty response from ${provider.name}`);
        }
        return {
          reply: finalText,
          action: latestAction,
          toolExecuted,
          naturalSummary: lastNaturalSummary
        };
      }

      messages.push({
        role: 'assistant',
        content: msg?.content ?? null,
        tool_calls: toolCalls
      });

      let stopNow = false;
      for (const tc of toolCalls) {
        const tcName = String(tc?.function?.name || '').trim();
        let tcArgs: Record<string, any> = {};
        try {
          tcArgs = typeof tc?.function?.arguments === 'string'
            ? (JSON.parse(tc.function.arguments || '{}') || {})
            : (tc?.function?.arguments || {});
        } catch {
          tcArgs = {};
        }

        if (tcName.startsWith('admin_') && !user.isAdmin) {
          return {
            reply: buildNonAdminRefusalMessage(userMessage),
            action: { type: 'none' },
            toolExecuted: false
          };
        }

        const toolRes = await executeTool(tcName, tcArgs);
        toolExecuted = true;
        if (toolRes.naturalSummary) lastNaturalSummary = toolRes.naturalSummary;
        if (toolRes.actionEffect) latestAction = toolRes.actionEffect;
        if (toolRes.stopAfterTool) stopNow = true;

        messages.push({
          role: 'tool',
          tool_call_id: tc.id || `call_${tcName}`,
          content: JSON.stringify(toolRes.data)
        });
      }

      if (stopNow) {
        return {
          reply: lastNaturalSummary || '',
          action: latestAction,
          toolExecuted,
          naturalSummary: lastNaturalSummary
        };
      }
    }

    return {
      reply: lastNaturalSummary || 'Done.',
      action: latestAction,
      toolExecuted,
      naturalSummary: lastNaturalSummary
    };
  } catch (err: any) {
    // Only fall back to non-tools JSON mode on the first round if the provider explicitly rejects `tools`
    const status = Number(err?.httpStatus || 0);
    const msgStr = String(err?.message || '').toLowerCase();
    const looksLikeToolsUnsupported =
      (status === 400 || status === 404 || status === 422) &&
      /(?:tool|function|unsupported|not allowed|invalid parameter|schema)/i.test(msgStr);
    if (!looksLikeToolsUnsupported || toolExecuted) {
      throw err;
    }

    const fallbackRaw = await callSingleAIProvider(
      provider,
      jsonFallbackInstruction,
      history,
      userMessage,
      { jsonMode: true, timeoutMs }
    );
    const parsed = parseAIJsonPayload(fallbackRaw);
    if (parsed.action.type !== 'none') {
      if (parsed.action.type.startsWith('admin_') && !user.isAdmin) {
        return {
          reply: buildNonAdminRefusalMessage(userMessage),
          action: { type: 'none' },
          toolExecuted: false
        };
      }
      const execRes = await executeTool(parsed.action.type, parsed.action);
      return {
        reply: parsed.reply || execRes.naturalSummary || '',
        action: execRes.actionEffect || { type: 'none' },
        toolExecuted: true,
        naturalSummary: execRes.naturalSummary
      };
    }
    return {
      reply: parsed.reply || 'How can I assist you?',
      action: { type: 'none' },
      toolExecuted: false
    };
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
  executeTool?: AIToolExecutor;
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

  const cleanUserMessage = stripReplyContextHeader(userMessage);

  if (!user.isAdmin && isExplicitAdminPrivilegeRequest(cleanUserMessage)) {
    return {
      ok: true,
      reply: buildNonAdminRefusalMessage(cleanUserMessage),
      action: { type: 'none' },
      failoverAttempts: 0
    };
  }

  if (isNaturalCloseAISessionIntent(cleanUserMessage)) {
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

  const toolInstruction = buildSystemInstruction(aiConfig, user, items, {
    botUsername: deps?.botUsername,
    botTitle: deps?.botTitle,
    chatType: deps?.chatType,
    memoryEntries: deps?.memoryEntries,
    totalRetainedMemory: deps?.totalRetainedMemory,
    memoryRetentionDays: deps?.memoryRetentionDays,
    mode: 'tools'
  });
  const jsonFallbackInstruction = buildSystemInstruction(aiConfig, user, items, {
    botUsername: deps?.botUsername,
    botTitle: deps?.botTitle,
    chatType: deps?.chatType,
    memoryEntries: deps?.memoryEntries,
    totalRetainedMemory: deps?.totalRetainedMemory,
    memoryRetentionDays: deps?.memoryRetentionDays,
    mode: 'json'
  });
  const toolExecutor = deps?.executeTool || createDefaultCatalogToolExecutor(items, user);

  let attempts = 0;
  let lastErrorMsg = '';

  for (const provider of candidates) {
    const modelChain = getProviderModelChain(provider);
    for (const modelId of modelChain) {
      attempts++;
      try {
        const providerAttempt: AIProviderConfig = { ...provider, model: modelId };

        if (deps?.callProvider) {
          const rawText = await deps.callProvider(
            providerAttempt,
            jsonFallbackInstruction,
            history,
            userMessage,
            { jsonMode: true }
          );
          const parsed = parseAIJsonPayload(rawText);

          // Strict server-side RBAC check before returning or running any privileged action
          if (parsed.action.type.startsWith('admin_') && !user.isAdmin) {
            await deps?.onProviderStatus?.(provider.id, { ok: true });
            return {
              ok: true,
              reply: buildNonAdminRefusalMessage(userMessage),
              action: { type: 'none' },
              providerUsed: `${provider.name} (${modelId})`,
              failoverAttempts: attempts
            };
          }

          let finalAction = parsed.action;
          let finalReply = sanitizeOutboundAIText(parsed.reply);
          let ranTool = false;

          if (parsed.action.type !== 'none' && deps?.executeTool) {
            const execRes = await toolExecutor(parsed.action.type, parsed.action);
            ranTool = true;
            finalAction = execRes.actionEffect || { type: 'none' };
            if (!finalReply && execRes.naturalSummary) {
              finalReply = sanitizeOutboundAIText(execRes.naturalSummary);
            }
          } else if (parsed.action.type !== 'none') {
            // Execute default catalog validation for deliver_item/setup_help so missing items never leak raw/empty replies
            const execRes = await toolExecutor(parsed.action.type, parsed.action);
            ranTool = true;
            if (parsed.action.type === 'deliver_item' && execRes.data?.found === false) {
              finalAction = { type: 'none' };
              finalReply = finalReply || execRes.naturalSummary || 'Sorry, the requested item was not found.';
            } else {
              finalAction = execRes.actionEffect || parsed.action;
              if (!finalReply && execRes.naturalSummary) {
                finalReply = sanitizeOutboundAIText(execRes.naturalSummary);
              }
            }
          }

          await deps?.onProviderStatus?.(provider.id, { ok: true });
          return {
            ok: true,
            reply: finalReply || 'How can I assist you?',
            action: finalAction,
            providerUsed: `${provider.name} (${modelId})`,
            failoverAttempts: attempts,
            toolExecuted: ranTool
          };
        }

        const toolResult = await callSingleAIProviderWithTools({
          provider: providerAttempt,
          toolSystemInstruction: toolInstruction,
          jsonFallbackInstruction,
          history,
          userMessage,
          user,
          executeTool: toolExecutor
        });

        if (toolResult.action.type.startsWith('admin_') && !user.isAdmin) {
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
        const cleanReply = sanitizeOutboundAIText(toolResult.reply) ||
          sanitizeOutboundAIText(toolResult.naturalSummary || '') ||
          'How can I assist you?';

        return {
          ok: true,
          reply: cleanReply,
          action: toolResult.action,
          providerUsed: `${provider.name} (${modelId})`,
          failoverAttempts: attempts,
          toolExecuted: toolResult.toolExecuted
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
