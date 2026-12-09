import { useState, useEffect, useCallback } from 'react';

export type ThemeMode = 'light' | 'dark' | 'evening';

const STORAGE_KEY = 'admin_panel_theme';
const THEME_ORDER: ThemeMode[] = ['light', 'dark', 'evening'];
const THEME_COLORS: Record<ThemeMode, string> = {
  light: '#eef2f6',
  dark: '#090a0d',
  evening: '#161224',
};

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage?.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'evening') {
      return saved;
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

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      window.localStorage?.setItem(STORAGE_KEY, theme);
    } catch {}
  }, [theme]);

  const cycleTheme = useCallback(() => {
    setThemeState((prev) => {
      const idx = THEME_ORDER.indexOf(prev);
      return THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    });
  }, []);

  return { theme, setTheme: setThemeState, cycleTheme };
}
