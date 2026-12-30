'use client';

/**
 * Per-device time-format preference (12h / 24h).
 *
 * Stored only in this browser's localStorage — it is a display
 * preference of the signed-in person on this device, not company
 * data, so it never touches the database. `null` (nothing stored)
 * means "automatic": fall back to the locale default, which is
 * what the app did before the toggle existed.
 */
import { useEffect, useState } from 'react';

export type TimeFormatPref = '12h' | '24h';
export type HourCycle = 'h12' | 'h23';

const STORAGE_KEY = 'attendai.timeFormat';
const EVENT_NAME = 'attendai:time-format-changed';

export function readTimeFormatPref(): TimeFormatPref | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === '12h' || value === '24h' ? value : null;
  } catch {
    return null;
  }
}

export function writeTimeFormatPref(pref: TimeFormatPref | null): void {
  try {
    if (pref === null) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, pref);
    }
  } catch {
    // Storage unavailable (private mode etc.) — the preference
    // simply will not persist; the live update below still applies.
  }
  window.dispatchEvent(new Event(EVENT_NAME));
}

export function prefToHourCycle(
  pref: TimeFormatPref | null
): HourCycle | undefined {
  if (pref === '12h') return 'h12';
  if (pref === '24h') return 'h23';
  return undefined;
}

/**
 * The hour cycle every `formatTime` call on this page should use.
 * Starts `undefined` so the first client render matches the server
 * HTML exactly (no hydration mismatch), then picks up the stored
 * preference after mount and follows later toggle changes live.
 */
export function useHourCycle(): HourCycle | undefined {
  const [cycle, setCycle] = useState<HourCycle | undefined>(undefined);
  useEffect(() => {
    const update = () => setCycle(prefToHourCycle(readTimeFormatPref()));
    update();
    window.addEventListener(EVENT_NAME, update);
    return () => window.removeEventListener(EVENT_NAME, update);
  }, []);
  return cycle;
}
