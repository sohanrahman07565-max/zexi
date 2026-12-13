import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Terminal, Trash2, X } from 'lucide-react';
import { api, LiveLogEntry } from '../lib/api';
import { toast } from '../lib/toast';

type StreamState = 'connecting' | 'live' | 'reconnecting' | 'error';

interface LiveServerConsoleProps {
  activeBotId?: string;
}

const MAX_CLIENT_LOGS = 400;

function normalizeClientScope(botId?: string): string {
  const raw = String(botId || '').trim();
  if (!raw || raw.toLowerCase() === 'main') return 'main';
  return raw;
}

function clientScopesMatch(entryBotId: string | undefined, targetBotId: string): boolean {
  const entryNorm = normalizeClientScope(entryBotId);
  const targetNorm = normalizeClientScope(targetBotId);
  if (targetNorm === 'main') return entryNorm === 'main';
  if (entryNorm === 'main') return false;
  if (entryNorm.toLowerCase() === targetNorm.toLowerCase()) return true;
  const strip = (s: string) => s.replace(/^clone_/i, '').replace(/[:_-]/g, '').toLowerCase();
  const s1 = strip(entryNorm);
  const s2 = strip(targetNorm);
  return s1 !== '' && s1 === s2;
}

function formatLogTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '--:--:--';
    return d.toLocaleTimeString('en-GB', { hour12: false });
  } catch {
    return '--:--:--';
  }
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripLeadingSourceTag(message: string, source: string, botId?: string): string {
  let clean = message.trim();
  if (source) {
    const srcPattern = new RegExp(
      `^(?:[\\u{1F300}-\\u{1FAFF}\\u2600-\\u27BF❌✅⚠️ℹ️🚀💾🔄🤖📡🔥⚡]+\\s*)?\\[${escapeRegExp(source)}(?::[^\\]]+)?\\]\\s*`,
      'u'
    );
    clean = clean.replace(srcPattern, '');
  }
  if (botId) {
    const botPattern = new RegExp(`^\\[${escapeRegExp(botId)}\\]\\s*`, 'i');
    clean = clean.replace(botPattern, '');
  }
  return clean || message;
}

function renderHighlightedCodeText(text: string): React.ReactNode {
  const tokenRegex =
    /("(?:\\.|[^"\\])*")(\s*:)?|('(?:\\.|[^'\\])*')|\b(true|false|null|undefined|OK|GET|POST|PUT|DELETE|PATCH|HTTP)\b|(-?\b\d+(?:\.\d+)?(?:ms|s)?\b)|([{}\[\],=])/g;
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const [full, dblStr, colon, sglStr, kw, num, punct] = match;
    if (dblStr) {
      if (colon) {
        nodes.push(
          <span key={keyIdx++} className="live-console-syn-key">
            {dblStr}
          </span>
        );
        nodes.push(
          <span key={keyIdx++} className="live-console-syn-punct">
            {colon}
          </span>
        );
      } else {
        nodes.push(
          <span key={keyIdx++} className="live-console-syn-str">
            {dblStr}
          </span>
        );
      }
    } else if (sglStr) {
      nodes.push(
        <span key={keyIdx++} className="live-console-syn-str">
          {sglStr}
        </span>
      );
    } else if (kw) {
      nodes.push(
        <span key={keyIdx++} className="live-console-syn-kw">
          {kw}
        </span>
      );
    } else if (num) {
      nodes.push(
        <span key={keyIdx++} className="live-console-syn-num">
          {num}
        </span>
      );
    } else if (punct) {
      nodes.push(
        <span key={keyIdx++} className="live-console-syn-punct">
          {punct}
        </span>
      );
    } else {
      nodes.push(full);
    }
    lastIdx = match.index + full.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes.length > 0 ? nodes : text;
}

export const LiveServerConsole: React.FC<LiveServerConsoleProps> = ({ activeBotId }) => {
  const targetBotId = normalizeClientScope(activeBotId || api.getActiveBotId());

  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [entries, setEntries] = useState<LiveLogEntry[]>([]);
  const [streamState, setStreamState] = useState<StreamState>('connecting');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [clearing, setClearing] = useState<boolean>(false);
  const [expandedStacks, setExpandedStacks] = useState<Record<string, boolean>>({});
  const [hasUnreadErrors, setHasUnreadErrors] = useState<boolean>(false);

  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef<boolean>(true);
  const lastSeqRef = useRef<number>(0);
  const isOpenRef = useRef<boolean>(false);
  isOpenRef.current = isOpen;

  useEffect(() => {
    // Reset displayed buffer strictly whenever switching Main Bot <-> Clone Bot
    setEntries([]);
    setExpandedStacks({});
    setHasUnreadErrors(false);
    setStreamError(null);
    lastSeqRef.current = 0;

    let unmounted = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let activeController: AbortController | null = null;

    const connect = async (attempt: number = 0) => {
      if (unmounted) return;
      activeController = new AbortController();
      setStreamState(attempt === 0 ? 'connecting' : 'reconnecting');

      try {
        await api.streamLiveLogs({
          botId: targetBotId,
          sinceSeq: lastSeqRef.current > 0 ? lastSeqRef.current : undefined,
          signal: activeController.signal,
          onOpen: () => {
            if (unmounted) return;
            setStreamState('live');
            setStreamError(null);
          },
          onInit: (payload) => {
            if (unmounted) return;
            if (payload.botId && !clientScopesMatch(payload.botId, targetBotId)) return;
            if (Number.isFinite(payload.latestSeq) && payload.latestSeq > lastSeqRef.current) {
              lastSeqRef.current = payload.latestSeq;
            }
            if (Array.isArray(payload.entries) && payload.entries.length > 0) {
              const scopedEntries = payload.entries.filter((e) => clientScopesMatch(e.botId, targetBotId));
              if (scopedEntries.length === 0) return;
              setEntries((prev) => {
                const existingSeqs = new Set(prev.map((p) => p.seq));
                const fresh = scopedEntries.filter((e) => !existingSeqs.has(e.seq));
                if (fresh.length === 0) return prev;
                const merged = [...prev, ...fresh].sort((a, b) => a.seq - b.seq);
                return merged.slice(-MAX_CLIENT_LOGS);
              });
            }
          },
          onLog: (entry) => {
            if (unmounted) return;
            if (!clientScopesMatch(entry.botId, targetBotId)) return;
            if (entry.seq > lastSeqRef.current) {
              lastSeqRef.current = entry.seq;
            }
            if (entry.level === 'error' && !isOpenRef.current) {
              setHasUnreadErrors(true);
            }
            setEntries((prev) => {
              if (prev.some((e) => e.seq === entry.seq)) return prev;
              const next = [...prev, entry];
              return next.length > MAX_CLIENT_LOGS ? next.slice(-MAX_CLIENT_LOGS) : next;
            });
          },
          onCleared: (payload) => {
            if (unmounted) return;
            if (payload?.botId && !clientScopesMatch(payload.botId, targetBotId)) return;
            if (Number.isFinite(payload?.latestSeq) && payload.latestSeq > lastSeqRef.current) {
              lastSeqRef.current = payload.latestSeq;
            }
            setEntries([]);
            setHasUnreadErrors(false);
          },
          onError: (err) => {
            if (unmounted) return;
            setStreamError(err.message);
            setStreamState('error');
          }
        });

        if (!unmounted) {
          const delayMs = Math.min(5000, 1000 + attempt * 800);
          reconnectTimer = setTimeout(() => {
            void connect(attempt + 1);
          }, delayMs);
        }
      } catch (err: any) {
        if (unmounted || err?.name === 'AbortError') return;
        setStreamError(err?.message || 'Disconnected from live log stream');
        setStreamState('reconnecting');
        const delayMs = Math.min(6000, 1200 + attempt * 1000);
        reconnectTimer = setTimeout(() => {
          void connect(attempt + 1);
        }, delayMs);
      }
    };

    void connect(0);

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (activeController) {
        try {
          activeController.abort();
        } catch {}
      }
    };
  }, [targetBotId]);

  useEffect(() => {
    if (!isOpen) return;
    setHasUnreadErrors(false);
    stickToBottomRef.current = true;
    const raf = requestAnimationFrame(() => {
      if (scrollBoxRef.current) {
        scrollBoxRef.current.scrollTop = scrollBoxRef.current.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !stickToBottomRef.current || !scrollBoxRef.current) return;
    const el = scrollBoxRef.current;
    el.scrollTop = el.scrollHeight;
  }, [entries, isOpen]);

  const handleScroll = () => {
    const el = scrollBoxRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  };

  const handleClear = async () => {
    if (clearing) return;
    setClearing(true);
    setEntries([]);
    setExpandedStacks({});
    setHasUnreadErrors(false);
    try {
      const res = await api.clearLiveLogs(targetBotId);
      if (Number.isFinite(res?.latestSeq) && res.latestSeq > lastSeqRef.current) {
        lastSeqRef.current = res.latestSeq;
      }
    } catch {
      // Keep local console cleared cleanly even if user lacks settings_edit permission
    } finally {
      setClearing(false);
    }
  };

  const handleCopyLogs = async () => {
    if (entries.length === 0) {
      toast.info('No logs to copy yet');
      return;
    }
    const text = entries
      .map((e) => {
        const cleanBody = stripLeadingSourceTag(e.message, e.source, e.botId);
        const head = `[${e.timestamp}] [${e.level.toUpperCase()}] [${e.source}${e.botId ? `:${e.botId}` : ''}] ${cleanBody}`;
        return e.stack ? `${head}\n${e.stack}` : head;
      })
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success(`Copied ${entries.length} log line(s)`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Unable to copy console logs');
    }
  };

  const toggleStack = (id: string) => {
    setExpandedStacks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const botScopeLabel = targetBotId === 'main' ? 'main' : targetBotId;
  const hasActiveLogs = entries.length > 0;

  return (
    <>
      {/* Floating Code Console Drawer (Collapsed by default, opens above bottom-right toggle icon) */}
      {isOpen && (
        <section
          aria-label="Live Server Console"
          className="live-console-shell fixed left-3 right-3 sm:left-auto sm:right-5 sm:w-[min(560px,calc(100vw-2.5rem))] bottom-[calc(8.6rem+env(safe-area-inset-bottom,0px))] md:bottom-[4.5rem] z-[45] rounded-2xl overflow-hidden border shadow-2xl"
        >
          {/* Realistic Code Console Header: 3 Colored Dots Left + Centered Title + ONLY Copy & Clear Right */}
          <div className="live-console-header h-10 px-3.5 border-b flex items-center gap-2 select-none">
            <div
              className={`flex items-center gap-1.5 shrink-0 ${hasActiveLogs ? 'live-console-dots-active' : ''}`}
              aria-hidden="true"
            >
              <span className="live-console-dot live-console-dot-r w-3 h-3 rounded-full inline-block" />
              <span className="live-console-dot live-console-dot-y w-3 h-3 rounded-full inline-block" />
              <span className="live-console-dot live-console-dot-g w-3 h-3 rounded-full inline-block" />
            </div>

            <div className="flex-1 min-w-0 flex items-center justify-center px-1 text-center">
              <span className="live-console-title text-[11.5px] font-mono font-medium truncate">
                console ({botScopeLabel}) — {entries.length} {entries.length === 1 ? 'log' : 'logs'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyLogs}
                title="Copy console logs"
                aria-label="Copy console logs"
                className="live-console-ctrl px-2 py-1 rounded-md border text-[10.5px] font-mono font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer transition-opacity hover:opacity-90 active:scale-95"
              >
                {copied ? <Check className="w-3 h-3 live-console-syn-str" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                type="button"
                onClick={handleClear}
                disabled={clearing}
                title="Clear console logs"
                aria-label="Clear console logs"
                className="live-console-ctrl px-2 py-1 rounded-md border text-[10.5px] font-mono font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer transition-opacity hover:opacity-90 active:scale-95 disabled:opacity-50"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          {/* Code-Style Real-Time Terminal Body */}
          <div
            ref={scrollBoxRef}
            onScroll={handleScroll}
            role="log"
            aria-live="polite"
            className="live-console-body h-64 sm:h-72 overflow-y-auto py-1.5 font-mono text-[12px] tabular-nums"
          >
            {streamError && streamState !== 'live' && (
              <div className="live-console-lvl-error px-3 py-1 text-[11px]">
                Stream notice: {streamError}
              </div>
            )}

            {entries.length === 0 ? (
              <div className="live-console-empty h-full flex items-center justify-center text-center px-4 py-8 text-[12px]">
                Waiting for log
              </div>
            ) : (
              entries.map((entry) => {
                const levelIcon =
                  entry.level === 'error'
                    ? '✕'
                    : entry.level === 'warn'
                    ? '⚠'
                    : entry.level === 'info'
                    ? 'ℹ'
                    : '›';
                const rowTone =
                  entry.level === 'error'
                    ? 'live-console-row live-console-row-error'
                    : entry.level === 'warn'
                    ? 'live-console-row live-console-row-warn'
                    : 'live-console-row';
                const levelColor =
                  entry.level === 'error'
                    ? 'live-console-lvl-error'
                    : entry.level === 'warn'
                    ? 'live-console-lvl-warn'
                    : 'live-console-lvl-info';
                const msgColor =
                  entry.level === 'error'
                    ? 'live-console-msg-error'
                    : entry.level === 'warn'
                    ? 'live-console-msg-warn'
                    : 'live-console-msg-info';
                const hasStack = Boolean(entry.stack && entry.stack.trim());
                const stackOpen = Boolean(expandedStacks[entry.id]);
                const cleanBody = stripLeadingSourceTag(entry.message, entry.source, entry.botId);

                return (
                  <div key={entry.id} className={rowTone}>
                    <div className="live-console-grid">
                      <span className={`font-bold select-none text-center ${levelColor}`}>
                        {levelIcon}
                      </span>
                      <pre className="live-console-pre">
                        <span className="live-console-source">
                          [{entry.source}{entry.botId ? `:${entry.botId}` : ''}]
                        </span>{' '}
                        <span className={msgColor}>{renderHighlightedCodeText(cleanBody)}</span>
                        {hasStack && (
                          <button
                            type="button"
                            onClick={() => toggleStack(entry.id)}
                            className="live-console-lvl-error text-[10.5px] underline ml-2 cursor-pointer"
                          >
                            {stackOpen ? 'hide trace' : 'stack'}
                          </button>
                        )}
                      </pre>
                      <span className="live-console-time select-none text-[10.5px] pt-0.5">
                        {formatLogTime(entry.timestamp)}
                      </span>
                    </div>

                    {hasStack && stackOpen && (
                      <pre className="live-console-stack mt-1 ml-6 p-2 rounded-md border text-[10.5px] whitespace-pre-wrap break-all overflow-x-auto">
                        {entry.stack}
                      </pre>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Small Floating Bottom-Right Corner Console Icon Toggle (Above mobile BottomNav) */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        title={isOpen ? 'Close Server Console' : 'Open Server Console'}
        aria-label={isOpen ? 'Close Server Console' : 'Open Server Console'}
        aria-expanded={isOpen}
        className="live-console-fab fixed right-3.5 sm:right-5 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:bottom-5 z-[45] w-11 h-11 rounded-2xl border shadow-xl flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer"
      >
        {isOpen ? (
          <X className="w-4 h-4" />
        ) : (
          <Terminal className="w-4 h-4" />
        )}
        {!isOpen && hasUnreadErrors && (
          <span
            className="live-console-badge absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-[#282c34]"
            aria-hidden="true"
          />
        )}
      </button>
    </>
  );
};
