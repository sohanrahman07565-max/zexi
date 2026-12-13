import { EventEmitter } from 'node:events';
import util from 'node:util';
import { storageContext } from './storage';

export type LiveLogLevel = 'info' | 'warn' | 'error';

export interface LiveLogEntry {
  seq: number;
  id: string;
  timestamp: string;
  level: LiveLogLevel;
  source: string;
  botId: string;
  message: string;
  stack?: string;
}

const MAX_LOG_ENTRIES = 600;
const MAX_MESSAGE_LEN = 3000;
const MAX_STACK_LEN = 2500;

export const logsBus = new EventEmitter();
logsBus.setMaxListeners(100);

const logBuffer: LiveLogEntry[] = [];
let nextSeq = 1;
let installed = false;

export function normalizeLogBotScope(botId?: string): string {
  const raw = String(botId || '').trim();
  if (!raw || raw.toLowerCase() === 'main') return 'main';
  return raw;
}

export function botScopesMatch(entryBotId: string | undefined, targetBotId?: string): boolean {
  const entryNorm = normalizeLogBotScope(entryBotId);
  const targetNorm = normalizeLogBotScope(targetBotId);
  if (targetNorm === 'main') {
    return entryNorm === 'main';
  }
  if (entryNorm === 'main') {
    return false;
  }
  if (entryNorm.toLowerCase() === targetNorm.toLowerCase()) {
    return true;
  }
  const strip = (s: string) => s.replace(/^clone_/i, '').replace(/[:_-]/g, '').toLowerCase();
  const strippedEntry = strip(entryNorm);
  const strippedTarget = strip(targetNorm);
  return strippedEntry !== '' && strippedEntry === strippedTarget;
}

export function redactLogSecrets(raw: unknown, maxLen: number = MAX_MESSAGE_LEN): string {
  const str = typeof raw === 'string' ? raw : String(raw ?? '');
  if (!str) return '';
  return str
    .replace(/(Bearer\s+)[A-Za-z0-9._\-~+/=]{8,}/gi, '$1[REDACTED]')
    .replace(/\b(sk-or-v1-[A-Za-z0-9_-]{8,}|sk-proj-[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{12,}|gsk_[A-Za-z0-9_-]{12,}|xai-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{16,})\b/g, '[REDACTED_KEY]')
    .replace(/\b\d{6,}:[A-Za-z0-9_-]{20,}\b/g, '[REDACTED_BOT_TOKEN]')
    .replace(/([?&](?:api_?key|key|token|secret|password|auth)=)[^&\s"'`]+/gi, '$1[REDACTED]')
    .slice(0, maxLen);
}

function extractSourceTag(text: string, fallback: string): string {
  const match = text.match(/\[([A-Za-z0-9 _:/.-]{2,32})\]/);
  if (match?.[1]) {
    return match[1].trim();
  }
  return fallback;
}

function inferBotId(text: string): string {
  try {
    const active = storageContext.getStore();
    if (active?.botId) return normalizeLogBotScope(active.botId);
  } catch {}
  const clonePatterns = [
    /\[ClonedBot[:\s]+(clone_[A-Za-z0-9_-]+|[A-Za-z0-9_-]{4,})\]/i,
    /\[(clone_[A-Za-z0-9_-]+)\b/i,
    /\((clone_[A-Za-z0-9_-]+)\)/i,
    /\bbot(?:Id)?[=:\s]+(clone_[A-Za-z0-9_-]+)/i,
    /\[BotSingletonLock\][^\n]*?\[(clone_[A-Za-z0-9_-]+)\b/i
  ];
  for (const re of clonePatterns) {
    const m = text.match(re);
    if (m?.[1]) return normalizeLogBotScope(m[1]);
  }
  return 'main';
}

function appendEntry(
  rawLevel: LiveLogLevel,
  args: unknown[],
  explicitSource?: string
): void {
  try {
    let extractedStack = '';
    const sanitizedArgs = args.map((arg) => {
      if (arg instanceof Error) {
        if (!extractedStack && arg.stack) {
          extractedStack = arg.stack;
        }
        return arg.message ? `${arg.name || 'Error'}: ${arg.message}` : (arg.name || 'Error');
      }
      if (arg && typeof arg === 'object' && typeof (arg as any).stack === 'string' && typeof (arg as any).message === 'string') {
        if (!extractedStack) {
          extractedStack = (arg as any).stack;
        }
        return `${(arg as any).name || 'Error'}: ${(arg as any).message}`;
      }
      return arg;
    });

    const formatted = util.formatWithOptions({ colors: false, depth: 3 }, ...sanitizedArgs);
    const cleanedMsg = redactLogSecrets(formatted.trim(), MAX_MESSAGE_LEN);
    if (!cleanedMsg) return;

    let effectiveLevel: LiveLogLevel = rawLevel;
    if (rawLevel === 'info') {
      if (cleanedMsg.includes('❌') || /\bERROR\b|\buncaughtException\b|\bunhandledRejection\b/i.test(cleanedMsg)) {
        effectiveLevel = 'error';
      } else if (cleanedMsg.includes('⚠️') || /\bWARN(?:ING)?\b/i.test(cleanedMsg)) {
        effectiveLevel = 'warn';
      }
    }

    const seq = nextSeq++;
    const entry: LiveLogEntry = {
      seq,
      id: `log_${seq}_${Date.now().toString(36)}`,
      timestamp: new Date().toISOString(),
      level: effectiveLevel,
      source: explicitSource || extractSourceTag(cleanedMsg, 'Server'),
      botId: inferBotId(cleanedMsg),
      message: cleanedMsg,
      ...(extractedStack
        ? { stack: redactLogSecrets(extractedStack.trim(), MAX_STACK_LEN) }
        : {})
    };

    logBuffer.push(entry);
    if (logBuffer.length > MAX_LOG_ENTRIES) {
      logBuffer.splice(0, logBuffer.length - MAX_LOG_ENTRIES);
    }

    logsBus.emit('entry', entry);
  } catch {
    // Never throw from console interception
  }
}

export function installLiveConsoleCapture(): void {
  if (installed) return;
  installed = true;

  const origLog = console.log.bind(console);
  const origInfo = console.info.bind(console);
  const origWarn = console.warn.bind(console);
  const origError = console.error.bind(console);

  console.log = (...args: unknown[]) => {
    origLog(...args);
    appendEntry('info', args);
  };

  console.info = (...args: unknown[]) => {
    origInfo(...args);
    appendEntry('info', args);
  };

  console.warn = (...args: unknown[]) => {
    origWarn(...args);
    appendEntry('warn', args);
  };

  console.error = (...args: unknown[]) => {
    origError(...args);
    appendEntry('error', args);
  };
}

export function getRecentLiveLogs(options?: {
  sinceSeq?: number;
  limit?: number;
  level?: 'all' | LiveLogLevel;
  botId?: string;
}): { entries: LiveLogEntry[]; latestSeq: number } {
  const sinceSeq = Number(options?.sinceSeq || 0);
  const limit = Math.max(1, Math.min(400, Number(options?.limit || 200)));
  const levelFilter = options?.level && options.level !== 'all' ? options.level : null;
  const botIdFilter = options?.botId ? normalizeLogBotScope(options.botId) : null;

  let filtered = logBuffer;
  if (botIdFilter) {
    filtered = filtered.filter((e) => botScopesMatch(e.botId, botIdFilter));
  }
  if (sinceSeq > 0) {
    filtered = filtered.filter((e) => e.seq > sinceSeq);
  }
  if (levelFilter) {
    filtered = filtered.filter((e) => e.level === levelFilter);
  }

  return {
    entries: filtered.slice(-limit),
    latestSeq: nextSeq - 1
  };
}

export function clearLiveLogs(botId?: string): { cleared: number; latestSeq: number; botId?: string } {
  if (botId) {
    const target = normalizeLogBotScope(botId);
    const before = logBuffer.length;
    for (let i = logBuffer.length - 1; i >= 0; i--) {
      if (botScopesMatch(logBuffer[i].botId, target)) {
        logBuffer.splice(i, 1);
      }
    }
    const cleared = before - logBuffer.length;
    logsBus.emit('cleared', { botId: target, latestSeq: nextSeq - 1 });
    return { cleared, latestSeq: nextSeq - 1, botId: target };
  }

  const count = logBuffer.length;
  logBuffer.length = 0;
  logsBus.emit('cleared', { latestSeq: nextSeq - 1 });
  return { cleared: count, latestSeq: nextSeq - 1 };
}

export function getLatestLiveLogSeq(): number {
  return nextSeq - 1;
}

function maskConsoleSecretValue(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '[REDACTED]';
  if (s.includes('••••')) return s;
  if (s.length <= 10) return '[REDACTED]';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

function sanitizeConsoleParams(value: unknown, depth: number = 0): unknown {
  if (depth > 4) return '[Object]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return redactLogSecrets(value, 240);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeConsoleParams(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (/api_?key|stt_?api_?key|secret|token|password|auth/i.test(k)) {
        out[k] = maskConsoleSecretValue(v);
      } else {
        out[k] = sanitizeConsoleParams(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export function emitAIConsoleExecLog(opts: {
  botId?: string;
  actorId?: string;
  actorName?: string;
  command: string;
  params?: Record<string, unknown>;
  ok: boolean;
  result?: string;
  durationMs?: number;
  level?: LiveLogLevel;
}): LiveLogEntry {
  let activeStoreBotId: string | undefined;
  try {
    activeStoreBotId = storageContext.getStore()?.botId;
  } catch {}
  const botId = normalizeLogBotScope(opts.botId || activeStoreBotId);
  const cleanCommand = String(opts.command || 'unknown_command').trim() || 'unknown_command';
  const safeActor = redactLogSecrets(
    String(opts.actorName || opts.actorId || 'Admin').trim().slice(0, 48),
    48
  );
  const safeParams = sanitizeConsoleParams(opts.params || {}) as Record<string, unknown>;
  const safeParamsStr = redactLogSecrets(JSON.stringify(safeParams), 900);
  const safeResultStr = redactLogSecrets(
    String(opts.result || (opts.ok ? 'Completed' : 'Failed')).replace(/\s+/g, ' ').trim(),
    500
  );
  const durationPart =
    typeof opts.durationMs === 'number' && Number.isFinite(opts.durationMs)
      ? ` duration=${Math.max(0, Math.round(opts.durationMs))}ms`
      : '';
  const statusTag = opts.ok ? 'OK' : 'ERROR';
  const body = `cmd="${cleanCommand}" status=${statusTag}${durationPart} actor="${safeActor}" args=${safeParamsStr} result=${JSON.stringify(safeResultStr)}`;
  const cleanedMsg = redactLogSecrets(body, MAX_MESSAGE_LEN);

  const seq = nextSeq++;
  const entry: LiveLogEntry = {
    seq,
    id: `log_${seq}_${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    level: opts.level || (opts.ok ? 'info' : 'error'),
    source: 'AI Console Exec',
    botId,
    message: cleanedMsg
  };

  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOG_ENTRIES) {
    logBuffer.splice(0, logBuffer.length - MAX_LOG_ENTRIES);
  }

  logsBus.emit('entry', entry);
  return entry;
}

