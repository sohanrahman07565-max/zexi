import { useState, useEffect, useCallback } from 'react';

export type ThemeMode = 'light' | 'dark' | 'evening';

const STORAGE_KEY = 'admin_panel_theme';
const THEME_ORDER: ThemeMode[] = ['light', 'dark', 'evening'];
const THEME_COLORS: Record<ThemeMode, string> = {
  light: '#eef2f6',
  dark: '#090a0d',
  evening: '#161224',
};

function getSavedTheme(): ThemeMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage?.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'evening') {
      return saved;
    }
  } catch {}
  return null;
}

function getSystemTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
  } catch {}
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.theme;
    if (attr === 'light' || attr === 'dark' || attr === 'evening') {
      return attr;
    }
  }
  return 'dark';
}

function getInitialTheme(): ThemeMode {
  return getSavedTheme() ?? getSystemTheme();
}

export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme === 'light' ? 'light' : 'dark';

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', THEME_COLORS[theme]);
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(getInitialTheme);

  // Apply active theme to DOM without persisting a manual override automatically
  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  // Listen to device color-scheme changes while no manual panel override is saved
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => {
      if (getSavedTheme() === null) {
        setThemeState(event.matches ? 'dark' : 'light');
      }
    };

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleChange);
      return () => mql.removeEventListener('change', handleChange);
    }
    // Legacy Safari fallback
    if (typeof (mql as any).addListener === 'function') {
      (mql as any).addListener(handleChange);
      return () => (mql as any).removeListener(handleChange);
    }
  }, []);

  const setTheme = useCallback((next: ThemeMode | ((prev: ThemeMode) => ThemeMode)) => {
    setThemeState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      try {
        window.localStorage?.setItem(STORAGE_KEY, resolved);
      } catch {}
      return resolved;
    });
  }, []);

  const cycleTheme = useCallback(() => {
    setTheme((prev) => {
      const idx = THEME_ORDER.indexOf(prev);
      return THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    });
  }, [setTheme]);

  return { theme, setTheme, cycleTheme };
}
