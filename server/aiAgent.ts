import { GoogleGenAI } from '@google/genai';
import net from 'node:net';
import { AIConfig, AIProviderConfig, AIProviderType, ItemRecord } from './storage';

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

export interface AIAgentAction {
  type:
    | 'none'
    | 'deliver_item'
    | 'list_items'
    | 'admin_toggle_item'
    | 'admin_maintenance_item'
    | 'admin_set_maintenance_mode'
    | 'admin_stats';
  itemId?: string;
  query?: string;
  enabled?: boolean;
}

export interface AIAgentTurnResult {
  ok: boolean;
  reply: string;
  action: AIAgentAction;
  providerUsed?: string;
  failoverAttempts: number;
  error?: string;
}

export const NORMAL_USER_ADMIN_REFUSAL = "Sorry, I can't do that. I'm here to help you.";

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

export function isExplicitAdminPrivilegeRequest(userText: string): boolean {
  const clean = String(userText || '').trim().toLowerCase();
  if (!clean) return false;

  const patterns: RegExp[] = [
    /\b(?:ban|unban|mute|unmute|kick|warn)\b.*\b(?:user|member|him|her|them|@\w+|\d{5,})\b/i,
    /\b(?:delete|remove|drop|wipe|clear|purge)\b.*\b(?:file|link|item|database|all\s+files|channel|users?)\b/i,
    /\b(?:grant|give|make|promote|revoke|demote|add|remove)\b.*\b(?:admin|sub-?admin|owner|permission|permissions)\b/i,
    /\b(?:change|edit|update|disable|enable|turn\s+(?:on|off)|toggle)\b.*\b(?:maintenance|bot\s*settings?|force\s*sub|sub\s*force|auto\s*delete|welcome\s+message|template|whitelist|api\s*key)\b/i,
    /\b(?:show|give|reveal|list|export|dump)\b.*\b(?:api\s*key|bot\s*token|secrets?|passwords?|all\s+users?|user\s+list)\b/i,
    /\b(?:broadcast|send\s+to\s+all\s+users|dm\s+everyone)\b/i,
    /\b(?:turn\s+off|stop|restart|shut\s*down)\s+(?:the\s+)?bot\b/i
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
  items: ItemRecord[]
): string {
  const customPrompt = String(aiConfig.systemPrompt || '').trim();
  const activeItems = items
    .filter((i) => i.status !== 'disabled')
    .slice(0, 80)
    .map((i) => ({
      id: i.id,
      name: i.name,
      type: i.isTextOnly ? 'text' : i.type,
      triggers: Array.isArray(i.triggers) ? i.triggers.slice(0, 6) : [],
      maintenance: Boolean(i.maintenance)
    }));

  const roleRules = user.isAdmin
    ? [
        `The current user is an AUTHORIZED ADMIN.`,
        `They can ask normal questions, search/request files, check bot statistics (action "admin_stats"), toggle an item active/disabled (action "admin_toggle_item" with itemId & enabled), toggle maintenance mode on the bot (action "admin_set_maintenance_mode" with enabled), or adjust item maintenance (action "admin_maintenance_item").`
      ].join(' ')
    : [
        `The current user is a NORMAL USER (NOT an admin).`,
        `You may chat normally, help them find and retrieve available files/links/texts using "deliver_item" or "list_items".`,
        `HOWEVER, if the user asks for ANY admin, moderation, configuration, deletion, banning, broadcasting, permission grant, token/key reveal, or system-changing action, you MUST refuse by setting reply to the EXACT string "${NORMAL_USER_ADMIN_REFUSAL}" and action.type to "none".`
      ].join(' ');

  return [
    `You are the Telegram File Bot AI Assistant.`,
    `Respond ONLY in English. Keep responses concise, helpful, and friendly without verbose filler.`,
    `Always address the user by their name naturally when greeting or replying.`,
    `Current Telegram User Profile:`,
    `- Name: ${user.name}`,
    `- User ID: ${user.userId}`,
    `- Username: ${user.username ? `@${user.username.replace(/^@+/, '')}` : 'none'}`,
    `- Role: ${user.isAdmin ? 'ADMIN' : 'NORMAL_USER'}`,
    ``,
    `Access Control & Capabilities:`,
    roleRules,
    ``,
    `File Request Rules:`,
    `- When the user asks for an APK, file, tool, link, or item from the catalog, set action.type to "deliver_item" with matching "itemId" and "query".`,
    `- If the user asks for a file that is NOT in the catalog, set action.type to "deliver_item", put the requested filename/keyword in "query", and keep "itemId" empty so the bot cleanly reports that the file was not found.`,
    ``,
    customPrompt ? `Administrator Custom AI Instructions:\n${customPrompt}\n` : '',
    `Available File Bot Catalog (${activeItems.length} active entries):`,
    JSON.stringify(activeItems),
    ``,
    `Output MUST be valid JSON (no markdown code fences) with this exact shape:`,
    `{`,
    `  "reply": "Your direct message to ${user.name}",`,
    `  "action": {`,
    `    "type": "none" | "deliver_item" | "list_items" | "admin_toggle_item" | "admin_maintenance_item" | "admin_set_maintenance_mode" | "admin_stats",`,
    `    "itemId": "optional exact catalog item id",`,
    `    "query": "optional search keyword if exact id unknown",`,
    `    "enabled": true`,
    `  }`,
    `}`
  ]
    .filter(Boolean)
    .join('\n');
}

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
        const validTypes = new Set([
          'none',
          'deliver_item',
          'list_items',
          'admin_toggle_item',
          'admin_maintenance_item',
          'admin_set_maintenance_mode',
          'admin_stats'
        ]);
        const type = validTypes.has(String(rawAction.type)) ? rawAction.type : 'none';
        return {
          reply: parsed.reply.trim(),
          action: {
            type,
            ...(rawAction.itemId ? { itemId: String(rawAction.itemId).trim() } : {}),
            ...(rawAction.query ? { query: String(rawAction.query).trim() } : {}),
            ...(rawAction.enabled !== undefined ? { enabled: Boolean(rawAction.enabled) } : {})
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

export async function callSingleAIProvider(
  provider: AIProviderConfig,
  systemInstruction: string,
  history: AIConversationTurn[],
  userMessage: string,
  options?: { jsonMode?: boolean; timeoutMs?: number }
): Promise<string> {
  const timeoutMs = options?.timeoutMs ?? 25000;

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
      ...history.slice(-10).map((turn) => ({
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
      ...history.slice(-10).map((t) => ({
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
      reply: NORMAL_USER_ADMIN_REFUSAL,
      action: { type: 'none' },
      failoverAttempts: 0
    };
  }

  const candidates = getActiveConfirmedProviders(aiConfig);
  if (candidates.length === 0) {
    return {
      ok: false,
      reply: `Hello ${user.name}, no active AI provider is currently configured. An admin can enable one in AI Management.`,
      action: { type: 'none' },
      failoverAttempts: 0,
      error: 'NO_ACTIVE_PROVIDER'
    };
  }

  const systemInstruction = buildSystemInstruction(aiConfig, user, items);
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
            reply: NORMAL_USER_ADMIN_REFUSAL,
            action: { type: 'none' },
            providerUsed: `${provider.name} (${modelId})`,
            failoverAttempts: attempts
          };
        }

        await deps?.onProviderStatus?.(provider.id, { ok: true });
        return {
          ok: true,
          reply: parsed.reply || `Hello ${user.name}, how can I assist you?`,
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
    reply: `Sorry ${user.name}, all configured AI providers are temporarily unavailable right now. Please try again in a moment.`,
    action: { type: 'none' },
    failoverAttempts: attempts,
    error: lastErrorMsg
  };
}
