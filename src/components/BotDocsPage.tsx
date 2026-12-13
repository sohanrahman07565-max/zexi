import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Search,
  Sun,
  Moon,
  Sparkles,
  Copy,
  Check,
  RefreshCw,
  Terminal,
  ShieldCheck,
  X
} from 'lucide-react';
import { api, BotDocSection, BotDocsSnapshot, getUrlBotId } from '../lib/api';
import type { ThemeMode } from '../hooks/useTheme';

interface BotDocsPageProps {
  theme: ThemeMode;
  onCycleTheme: () => void;
}

const THEME_LABEL: Record<ThemeMode, string> = {
  light: 'Light',
  dark: 'Dark',
  evening: 'Evening'
};

export const BotDocsPage: React.FC<BotDocsPageProps> = ({
  theme,
  onCycleTheme
}) => {
  const [docs, setDocs] = useState<BotDocsSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeSectionId, setActiveSectionId] = useState<string>('core-delivery');
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  const loadDocs = async () => {
    setLoading(true);
    setError(null);
    try {
      const botId = getUrlBotId() || 'main';
      const res = await api.getBotDocs(botId);
      setDocs(res.docs);
      if (res.docs?.sections?.length && !res.docs.sections.some((s) => s.id === activeSectionId)) {
        setActiveSectionId(res.docs.sections[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load bot documentation.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDocs();
  }, []);

  useEffect(() => {
    if (docs?.title && typeof document !== 'undefined') {
      document.title = docs.title;
    }
  }, [docs?.title]);

  const filteredSections = useMemo<BotDocSection[]>(() => {
    const sections = docs?.sections || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sections;

    return sections
      .map((section) => {
        const sectionMatches =
          section.title.toLowerCase().includes(q) ||
          section.summary.toLowerCase().includes(q);
        if (sectionMatches) return section;

        const matchingCommands = (section.commands || []).filter(
          (cmd) =>
            cmd.command.toLowerCase().includes(q) ||
            cmd.summary.toLowerCase().includes(q) ||
            cmd.audience.toLowerCase().includes(q)
        );
        const matchingRules = (section.rules || []).filter(
          (rule) =>
            rule.title.toLowerCase().includes(q) ||
            rule.detail.toLowerCase().includes(q)
        );

        if (matchingCommands.length === 0 && matchingRules.length === 0) {
          return null;
        }
        return {
          ...section,
          commands: matchingCommands.length > 0 ? matchingCommands : undefined,
          rules: matchingRules
        };
      })
      .filter((s): s is BotDocSection => Boolean(s));
  }, [docs?.sections, searchQuery]);

  const scrollToSection = (sectionId: string) => {
    setActiveSectionId(sectionId);
    if (typeof document === 'undefined') return;
    const el = document.getElementById(`doc-sec-${sectionId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleCopyDocsLink = async () => {
    if (typeof window === 'undefined') return;
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {}
  };

  const live = docs?.liveState;

  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Sparkles;

  return (
    <div className="app-theme-shell relative min-h-[100dvh] w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-x-clip">
      <div className="aurora" aria-hidden="true" />

      {/* Compact Sticky Top Navigation */}
      <header
        className="sticky top-0 z-30 border-b border-[var(--glass-border)] backdrop-blur-md"
        style={{ background: 'var(--nav-bg)' }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center border border-[var(--glass-border)] shrink-0"
              style={{ background: 'var(--surface-sub)' }}
            >
              <BookOpen className="w-4 h-4 text-[var(--a)]" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-[var(--text-primary)] truncate">
                {docs?.title || 'Bot System Documentation'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] font-mono truncate">
                {live?.botUsername ? `@${live.botUsername}` : 'Bot Reference'} · /docs · /doc
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyDocsLink}
              className="tap px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[var(--glass-border)] flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              style={{ background: 'var(--surface-input)' }}
              title="Copy documentation URL"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copiedUrl ? 'Copied' : 'Copy Link'}</span>
            </button>

            <button
              type="button"
              onClick={onCycleTheme}
              className="tap px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[var(--glass-border)] flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              style={{ background: 'var(--surface-input)' }}
              title="Switch theme (Light / Dark / Evening)"
            >
              <ThemeIcon className="w-3.5 h-3.5 text-[var(--a)]" />
              <span className="hidden sm:inline">{THEME_LABEL[theme]}</span>
            </button>

            <button
              type="button"
              onClick={loadDocs}
              disabled={loading}
              className="tap p-1.5 rounded-lg border border-[var(--glass-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
              style={{ background: 'var(--surface-input)' }}
              title="Refresh documentation"
              aria-label="Refresh documentation"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {loading && !docs ? (
          <div className="glass rounded-xl p-8 text-center text-sm text-[var(--text-muted)] flex items-center justify-center gap-2.5">
            <RefreshCw className="w-4 h-4 animate-spin text-[var(--a)]" />
            <span>Loading live bot system documentation...</span>
          </div>
        ) : error && !docs ? (
          <div className="glass rounded-xl p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-rose-500">{error}</p>
            <button
              type="button"
              onClick={loadDocs}
              className="tap px-4 py-2 rounded-lg text-xs font-semibold text-white"
              style={{ background: 'var(--a)' }}
            >
              Retry
            </button>
          </div>
        ) : docs ? (
          <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-6 lg:gap-8 items-start">
            {/* Desktop Sticky Table of Contents */}
            <aside className="hidden lg:block sticky top-20 space-y-4">
              <div className="glass rounded-xl p-3.5 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] px-2">
                  Contents
                </div>
                <nav className="space-y-0.5" aria-label="Documentation sections">
                  {docs.sections.map((section) => {
                    const isActive = activeSectionId === section.id;
                    return (
                      <button
                        key={section.id}
                        type="button"
                        onClick={() => scrollToSection(section.id)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer truncate ${
                          isActive
                            ? 'text-[var(--text-primary)] font-semibold'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                        style={isActive ? { background: 'var(--surface-sub)' } : undefined}
                      >
                        {section.title}
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="glass rounded-xl p-3.5 space-y-1.5 text-[11px] text-[var(--text-muted)]">
                <div className="font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--a)]" />
                  <span>AI Knowledge Synced</span>
                </div>
                <p className="leading-relaxed">
                  These rules, commands, and custom administrator notes are read directly by the bot&apos;s AI Agent on every session turn.
                </p>
              </div>
            </aside>

            {/* Main Documentation Body */}
            <main className="min-w-0 space-y-6">
              {/* Hero Header & Live Snapshot Grid */}
              <section className="glass rounded-xl p-5 sm:p-6 space-y-5">
                <div className="space-y-1.5">
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-balance text-[var(--text-primary)]">
                    {docs.title}
                  </h1>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                    {docs.subtitle}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    Bot ID: <span className="font-mono">{live?.botId || 'main'}</span> · Mode:{' '}
                    <span className="font-mono">{live?.botMode || 'file_bot'}</span> · Synced{' '}
                    {new Date(docs.generatedAt).toLocaleString()}
                  </p>
                </div>

                {/* 4-Column Live Configuration Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div
                    className="rounded-lg p-3 border border-[var(--glass-border)]"
                    style={{ background: 'var(--surface-input)' }}
                  >
                    <div className="text-[11px] text-[var(--text-muted)] font-medium">Catalog Items</div>
                    <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                      {live?.activeItemsCount ?? 0}
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        {' '}/ {live?.totalItemsCount ?? 0}
                      </span>
                    </div>
                  </div>

                  <div
                    className="rounded-lg p-3 border border-[var(--glass-border)]"
                    style={{ background: 'var(--surface-input)' }}
                  >
                    <div className="text-[11px] text-[var(--text-muted)] font-medium">Broadcast Limit</div>
                    <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                      60s
                      <span className="text-xs font-normal text-[var(--text-muted)]"> strict cap</span>
                    </div>
                  </div>

                  <div
                    className="rounded-lg p-3 border border-[var(--glass-border)]"
                    style={{ background: 'var(--surface-input)' }}
                  >
                    <div className="text-[11px] text-[var(--text-muted)] font-medium">Force Subscribe</div>
                    <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                      {live?.forceSubEnabled ? 'ON' : 'OFF'}
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        {' '}· {live?.requiredChannelsCount ?? 0} ch
                      </span>
                    </div>
                  </div>

                  <div
                    className="rounded-lg p-3 border border-[var(--glass-border)]"
                    style={{ background: 'var(--surface-input)' }}
                  >
                    <div className="text-[11px] text-[var(--text-muted)] font-medium">AI Agent</div>
                    <div className="mt-0.5 text-lg font-bold tabular-nums text-[var(--text-primary)]">
                      {live?.aiEnabled ? 'Active' : 'Off'}
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        {' '}· {live?.aiMemoryRetentionDays ?? 7}d mem
                      </span>
                    </div>
                  </div>
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search commands, rules, broadcast limits, moderation, panels..."
                    className="w-full pl-9 pr-9 py-2.5 rounded-lg text-xs sm:text-sm border border-[var(--glass-border)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                    style={{ background: 'var(--surface-input)' }}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="app-close-btn absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md border border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Mobile Section Quick Jump */}
                <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1">
                  {docs.sections.map((section) => (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => scrollToSection(section.id)}
                      className="shrink-0 px-2.5 py-1 rounded-md text-[11px] font-semibold border border-[var(--glass-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      style={{ background: 'var(--surface-input)' }}
                    >
                      {section.title}
                    </button>
                  ))}
                </div>
              </section>

              {/* Documentation Sections */}
              {filteredSections.length === 0 ? (
                <div className="glass rounded-xl p-8 text-center text-xs sm:text-sm text-[var(--text-muted)]">
                  No documentation sections match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                filteredSections.map((section) => (
                  <section
                    key={section.id}
                    id={`doc-sec-${section.id}`}
                    className="glass rounded-xl p-5 sm:p-6 space-y-4 scroll-mt-20"
                  >
                    <div className="space-y-1 border-b border-[var(--glass-border)] pb-3">
                      <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)]">
                        {section.title}
                      </h2>
                      <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                        {section.summary}
                      </p>
                    </div>

                    {section.commands && section.commands.length > 0 && (
                      <div className="overflow-x-auto rounded-lg border border-[var(--glass-border)]">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                          <thead>
                            <tr
                              className="border-b border-[var(--glass-border)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]"
                              style={{ background: 'var(--surface-sub)' }}
                            >
                              <th className="py-2.5 px-3 font-semibold">Command</th>
                              <th className="py-2.5 px-3 font-semibold">Access</th>
                              <th className="py-2.5 px-3 font-semibold">Behavior</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--glass-border)]">
                            {section.commands.map((cmd) => (
                              <tr key={cmd.command} style={{ background: 'var(--surface-input)' }}>
                                <td className="py-2.5 px-3 font-mono font-semibold text-[var(--kw-text)] whitespace-nowrap align-top">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Terminal className="w-3 h-3 shrink-0 opacity-75" />
                                    {cmd.command}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-[11px] font-medium text-[var(--text-muted)] whitespace-nowrap align-top">
                                  {cmd.audience}
                                </td>
                                <td className="py-2.5 px-3 text-xs text-[var(--text-secondary)] leading-relaxed align-top">
                                  {cmd.summary}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {section.rules.length > 0 && (
                      <div className="grid grid-cols-1 gap-3">
                        {section.rules.map((rule) => (
                          <div
                            key={rule.title}
                            className="rounded-lg p-3.5 border border-[var(--glass-border)] space-y-1"
                            style={{ background: 'var(--surface-input)' }}
                          >
                            <h3 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                              {rule.title}
                            </h3>
                            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                              {rule.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                ))
              )}
            </main>
          </div>
        ) : null}
      </div>
    </div>
  );
};
