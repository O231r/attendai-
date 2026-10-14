'use client';

import { useEffect, useState } from 'react';

/**
 * Live countdown that ticks every second.
 * Used for the shift countdown (FR-4.2), the
 * work timer (FR-2.1) and the break countdown (FR-3.1).
 */
export function useCountdown(targetIso: string | null | undefined) {
  const [remaining, setRemaining] = useState<number>(() =>
    targetIso ? Math.max(0, new Date(targetIso).getTime() - Date.now()) : 0
  );

  useEffect(() => {
    if (!targetIso) {
      setRemaining(0);
      return;
    }
    const tick = () =>
      setRemaining(Math.max(0, new Date(targetIso).getTime() - Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [targetIso]);

  return remaining;
}

/** ms → "1h 23m 45s" */
export function formatCountdown(ms: number, locale: string): string {
  if (ms <= 0) return '00:00:00';
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (locale === 'ar') {
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}
