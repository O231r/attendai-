'use client';

/**
 * Per-device appearance preference (light / dark / automatic).
 *
 * Stored only in this browser's localStorage — a display
 * preference of the signed-in person on this device, like the
 * time-format toggle, so it never touches the database. `null`
 * (nothing stored) means "automatic": follow the OS setting.
 * The resolved value lands on <html data-theme> and the token
 * definitions in globals.css do the rest; an inline script in
 * the root layout applies it before the first paint.
 */
import { useEffect, useState } from 'react';

export type ThemePref = 'light' | 'dark';

const STORAGE_KEY = 'attendai.theme';
const EVENT_NAME = 'attendai:theme-changed';
const DARK_QUERY = '(prefers-color-scheme: dark)';

export function readThemePref(): ThemePref | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

export function resolveTheme(pref: ThemePref | null): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  if (
    typeof window !== 'undefined' &&
    window.matchMedia(DARK_QUERY).matches
  ) {
    return 'dark';
  }
  return 'light';
}

export function applyTheme(pref: ThemePref | null): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', resolveTheme(pref));
}

export function writeThemePref(pref: ThemePref | null): void {
  try {
    if (pref === null) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, pref);
    }
  } catch {
    // Storage unavailable (private mode etc.) — the preference
    // simply will not persist; the live switch below still applies.
  }
  applyTheme(pref);
  window.dispatchEvent(new Event(EVENT_NAME));
}

/** Follow OS theme changes while the preference is "automatic". */
let watching = false;
function watchSystemTheme(): void {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  const query = window.matchMedia(DARK_QUERY);
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', () => {
      if (readThemePref() === null) applyTheme(null);
    });
  }
}
watchSystemTheme();

/**
 * The stored preference. Starts `null` so the first client render
 * matches the server HTML exactly (no hydration mismatch), then
 * picks up the stored value after mount.
 */
export function useThemePref(): ThemePref | null {
  const [pref, setPref] = useState<ThemePref | null>(null);
  useEffect(() => {
    const update = () => setPref(readThemePref());
    update();
    applyTheme(readThemePref());
    window.addEventListener(EVENT_NAME, update);
    return () => window.removeEventListener(EVENT_NAME, update);
  }, []);
  return pref;
}

/**
 * The resolved scheme ('light' | 'dark') for components that need
 * the actual value rather than the preference (the toaster).
 * Follows the attribute the toggle and the pre-paint script set.
 */
export function useResolvedTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  useEffect(() => {
    const update = () =>
      setTheme(
        document.documentElement.getAttribute('data-theme') === 'dark'
          ? 'dark'
          : 'light'
      );
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);
  return theme;
}
