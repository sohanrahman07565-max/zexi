import React, { useState, useEffect, useRef } from 'react';
import { Send, RefreshCw, Settings, Bot, ChevronDown } from 'lucide-react';
import { AdminUser, DesignConfig } from '../lib/api';
import { ThemeMode } from '../hooks/useTheme';

interface DynamicIslandHeaderProps {
  currentTab: string;
  currentUser: AdminUser;
  design: DesignConfig;
  isBotConnected: boolean;
  botDisplayName: string;
  totalItems: number;
  totalUsers: number;
  onlineUsers: number;
  canSwitchBots?: boolean;
  theme: ThemeMode;
  onCycleTheme: () => void;
  onNavigateMore: () => void;
  onRefresh?: () => Promise<void> | void;
  onOpenBotSwitcher?: () => void;
}

const TAB_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  files: 'Files & Links',
  filters: 'Bot Filters',
  design: 'App Design',
  more: 'More Options',
};

const THEME_LABELS: Record<ThemeMode, string> = {
  light: 'Light theme (tap to switch to Dark)',
  dark: 'Dark theme (tap to switch to Evening)',
  evening: 'Evening Moon theme (tap to switch to Light)',
};

const ThemeIconButton: React.FC<{
  theme: ThemeMode;
  onClick: (e: React.MouseEvent) => void;
}> = ({ theme, onClick }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={THEME_LABELS[theme]}
      title={THEME_LABELS[theme]}
      className="tap w-8 h-8 rounded-xl flex items-center justify-center shrink-0 cursor-pointer border transition-colors"
      style={{
        background: 'var(--surface-badge)',
        borderColor: 'var(--surface-badge-border)',
      }}
    >
      {theme === 'light' ? (
        /* Sun / Day SVG Icon */
        <svg
          viewBox="0 0 24 24"
          className="w-[17px] h-[17px]"
          style={{ color: '#d97706' }}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4.2" fill="currentColor" fillOpacity="0.22" />
          <path d="M12 2.5v2.2M12 19.3v2.2M4.93 4.93l1.55 1.55M17.52 17.52l1.55 1.55M2.5 12h2.2M19.3 12h2.2M4.93 19.07l1.55-1.55M17.52 6.48l1.55-1.55" />
        </svg>
      ) : theme === 'dark' ? (
        /* Night / Dark Sky SVG Icon */
        <svg
          viewBox="0 0 24 24"
          className="w-[17px] h-[17px]"
          style={{ color: '#93c5fd' }}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path
            d="M19.5 14.2A7.8 7.8 0 0 1 9.8 4.5a7.8 7.8 0 1 0 9.7 9.7z"
            fill="currentColor"
            fillOpacity="0.22"
          />
          <path d="M17.5 5.5v2M16.5 6.5h2" />
          <circle cx="20" cy="9.5" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      ) : (
        /* Evening / Moon Dusk SVG Icon */
        <svg
          viewBox="0 0 24 24"
          className="w-[17px] h-[17px]"
          style={{ color: '#fde68a' }}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path
            d="M16.2 14.4A6.2 6.2 0 0 1 9.6 6.2a6.4 6.4 0 1 0 8.2 8.2c-.5.1-1 .0-1.6 0z"
            fill="currentColor"
            fillOpacity="0.32"
          />
          <path d="M3.5 18.2c2.8-1 5.6-1 8.5 0s5.7 1 8.5 0" strokeOpacity="0.75" />
          <circle cx="17.8" cy="6.2" r="1.1" fill="currentColor" stroke="none" />
        </svg>
      )}
    </button>
  );
};

const DynamicIslandHeaderComponent: React.FC<DynamicIslandHeaderProps> = ({
  currentTab,
  currentUser,
  design,
  isBotConnected,
  botDisplayName,
  totalItems,
  totalUsers,
  onlineUsers,
  canSwitchBots,
  theme,
  onCycleTheme,
  onNavigateMore,
  onRefresh,
  onOpenBotSwitcher,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const islandRef = useRef<HTMLDivElement | null>(null);

  const tabTitle = TAB_LABELS[currentTab] || 'More Options';

  useEffect(() => {
    if (!expanded) return;
    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      if (islandRef.current && !islandRef.current.contains(event.target as Node)) {
        setExpanded(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, [expanded]);

  const handleRefreshClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onRefresh || refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      window.setTimeout(() => setRefreshing(false), 450);
    }
  };

  const handleThemeCycle = (e: React.MouseEvent) => {
    e.stopPropagation();
    onCycleTheme();
  };

  return (
    <header className="sticky top-[max(0.5rem,env(safe-area-inset-top))] md:static z-30 mb-3.5 md:mb-5 flex justify-center md:block shrink-0 pointer-events-none md:pointer-events-auto">
      {/* Desktop Workspace Header Bar */}
      <div className="hidden md:flex items-center justify-between gap-4 glass rounded-2xl px-5 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-lg font-extrabold tracking-tight text-[var(--text-primary)] truncate">
            {tabTitle}
          </h1>
          <div className="h-4 w-px bg-[var(--glass-border)] shrink-0" />
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] min-w-0">
            {isBotConnected ? (
              <>
                <span className="lg-dot" />
                <span className="truncate">{botDisplayName || 'Bot Connected'}</span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-[var(--text-muted)] shrink-0" />
                <span className="truncate">Bot Offline</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums whitespace-nowrap"
            style={{
              background: 'var(--surface-badge)',
              borderColor: 'var(--surface-badge-border)',
            }}
          >
            <span>{totalItems} Items</span>
            <span className="text-[var(--text-muted)]">·</span>
            <span>{totalUsers.toLocaleString()} Users</span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className={theme === 'light' ? 'text-emerald-700 font-bold' : 'text-emerald-400'}>
              {onlineUsers.toLocaleString()} Online
            </span>
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={handleRefreshClick}
              className="tap px-3 py-1.5 rounded-xl border text-[var(--text-primary)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              style={{
                background: 'var(--surface-badge)',
                borderColor: 'var(--surface-badge-border)',
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Sync Data</span>
            </button>
          )}

          {canSwitchBots && onOpenBotSwitcher && (
            <button
              type="button"
              onClick={() => onOpenBotSwitcher()}
              className="tap px-3 py-1.5 rounded-xl border text-[var(--text-primary)] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              style={{
                background: 'color-mix(in srgb, var(--a) 20%, transparent)',
                borderColor: 'color-mix(in srgb, var(--a) 50%, transparent)',
              }}
            >
              <Bot className="w-3.5 h-3.5 shrink-0" />
              <span>Switch Bot</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateMore()}
            title={`Logged in as ${currentUser.role === 'owner' ? 'Owner' : 'Administrator'} (${currentUser.name})`}
            className="lg-badge tap cursor-pointer whitespace-nowrap shrink-0"
          >
            {currentUser.role === 'owner' ? 'Owner' : 'Admin'}
          </button>

          {/* Single Icon-Only Top-Corner SVG Theme Switcher */}
          <ThemeIconButton theme={theme} onClick={handleThemeCycle} />
        </div>
      </div>

      {/* Mobile Dynamic Island Capsule */}
      <div
        ref={islandRef}
        className={`md:hidden glass pointer-events-auto overflow-hidden transition-[padding] duration-150 ease-out w-full rounded-[26px] px-3 sm:px-3.5 ${
          expanded ? 'py-3' : 'py-2.5'
        }`}
      >
        {/* Compact Header Row */}
        <div
          role="button"
          tabIndex={0}
          aria-expanded={expanded}
          aria-label="Toggle telemetry drawer"
          onClick={() => setExpanded((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setExpanded((prev) => !prev);
            }
          }}
          className="relative z-10 flex items-center justify-between gap-2 cursor-pointer select-none"
        >
          {/* Left: Logo + Title + Live Status */}
          <div className="flex items-center gap-2.5 min-w-0 pr-1">
            <div
              className="btn-solid w-[38px] h-[38px] rounded-[13px] flex items-center justify-center font-black text-base overflow-hidden shrink-0 border border-white/30"
              style={{
                background: 'linear-gradient(135deg, var(--a), var(--a2))',
              }}
            >
              {design.loginLogoUrl ? (
                <>
                  <img
                    src={design.loginLogoUrl}
                    alt="Logo"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLElement).style.display = 'none';
                      const fallback = e.currentTarget.parentElement?.querySelector(
                        '.appbar-fallback'
                      ) as HTMLElement;
                      if (fallback) fallback.style.display = 'flex';
                    }}
                  />
                  <div className="appbar-fallback hidden w-full h-full items-center justify-center text-white">
                    <Send className="w-4 h-4 text-white" />
                  </div>
                </>
              ) : (
                <Send className="w-4 h-4 text-white" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h1 className="text-[16px] font-extrabold tracking-tight leading-tight truncate text-[var(--text-primary)]">
                  {tabTitle}
                </h1>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 transition-transform duration-150 ${
                    expanded ? 'rotate-180 text-[var(--text-primary)]' : ''
                  }`}
                />
              </div>

              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)] mt-0.5 min-w-0">
                {isBotConnected ? (
                  <>
                    <span className="lg-dot" />
                    <span className="truncate">{botDisplayName || 'Bot Connected'}</span>
                  </>
                ) : (
                  <>
                    <span className="w-2 h-2 rounded-full bg-[var(--text-muted)] shrink-0" />
                    <span className="truncate">Bot Offline</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right Corner: Role Badge + Single Icon-Only SVG Theme Switcher */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigateMore();
              }}
              title={`Logged in as ${currentUser.role === 'owner' ? 'Owner' : 'Administrator'} (${currentUser.name})`}
              className="lg-badge tap cursor-pointer whitespace-nowrap shrink-0"
            >
              {currentUser.role === 'owner' ? 'Owner' : 'Admin'}
            </button>
            <ThemeIconButton theme={theme} onClick={handleThemeCycle} />
          </div>
        </div>

        {/* Expanded Live Telemetry Drawer */}
        {expanded && (
          <div
            className="relative z-10 mt-3 pt-3 border-t space-y-2.5"
            style={{ borderColor: 'var(--glass-border)' }}
          >
            <div className="grid grid-cols-3 gap-2">
              <div
                className="px-2.5 py-2 rounded-2xl border text-center"
                style={{
                  background: 'var(--surface-sub)',
                  borderColor: 'var(--glass-border)',
                }}
              >
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-bold">
                  Items
                </div>
                <div className="text-sm font-extrabold text-[var(--text-primary)] tabular-nums mt-0.5">
                  {totalItems}
                </div>
              </div>
              <div
                className="px-2.5 py-2 rounded-2xl border text-center"
                style={{
                  background: 'var(--surface-sub)',
                  borderColor: 'var(--glass-border)',
                }}
              >
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-bold">
                  Users
                </div>
                <div className="text-sm font-extrabold text-[var(--text-primary)] tabular-nums mt-0.5">
                  {totalUsers}
                </div>
              </div>
              <div
                className="px-2.5 py-2 rounded-2xl border text-center"
                style={{
                  background: 'var(--surface-sub)',
                  borderColor: 'var(--glass-border)',
                }}
              >
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-bold">
                  Online
                </div>
                <div className={`text-sm font-extrabold tabular-nums mt-0.5 ${theme === 'light' ? 'text-emerald-700' : 'text-emerald-400'}`}>
                  {onlineUsers}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {onRefresh && (
                <button
                  type="button"
                  onClick={handleRefreshClick}
                  className="tap flex-1 min-w-[96px] px-2.5 py-2 rounded-xl border text-[var(--text-primary)] text-[11px] font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  style={{
                    background: 'var(--surface-badge)',
                    borderColor: 'var(--surface-badge-border)',
                  }}
                >
                  <RefreshCw className={`w-3 h-3 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>Sync Data</span>
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded(false);
                  onNavigateMore();
                }}
                className="tap flex-1 min-w-[96px] px-2.5 py-2 rounded-xl border text-[var(--text-primary)] text-[11px] font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                style={{
                  background: 'var(--surface-badge)',
                  borderColor: 'var(--surface-badge-border)',
                }}
              >
                <Settings className="w-3 h-3 shrink-0" />
                <span>Controls</span>
              </button>
              {canSwitchBots && onOpenBotSwitcher && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpanded(false);
                    onOpenBotSwitcher();
                  }}
                  className="tap flex-1 min-w-[96px] px-2.5 py-2 rounded-xl border text-[var(--text-primary)] text-[11px] font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  style={{
                    background: 'color-mix(in srgb, var(--a) 20%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--a) 50%, transparent)',
                  }}
                >
                  <Bot className="w-3 h-3 shrink-0" />
                  <span>Switch Bot</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
};

export const DynamicIslandHeader = React.memo(DynamicIslandHeaderComponent);
