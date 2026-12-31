'use client';

/**
 * Motion helpers (CSS-first; this file holds only the one piece
 * of choreography CSS cannot do alone: a number easing toward
 * its next value when live data changes it).
 */
import { useEffect, useRef, useState } from 'react';

/**
 * Ease the displayed number toward `target` whenever it changes
 * (the dashboard refreshes over the socket; rolling figures beat
 * jumping ones). The first render shows the real value so there
 * is no hydration mismatch and no flash. Reduced-motion
 * preferences get the plain value instantly.
 */
export function useAnimatedNumber(target: number, duration = 650): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = currentRef.current;
    if (from === target) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(from + (target - from) * eased);
      currentRef.current = current;
      setDisplay(current);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [target, duration]);

  return display;
}
