'use client';

/**
 * Motion helpers (CSS-first; this file holds only the one piece
 * of choreography CSS cannot do alone: a number easing toward
 * its next value).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Count up from zero on mount, then ease toward every later
 * value (the dashboard refreshes over the socket; rolling
 * figures beat jumping ones). The layout effect runs before
 * first paint, so the count-up never flashes the final value
 * and there is no hydration mismatch. Reduced-motion
 * preferences get the plain value instantly.
 */
export function useAnimatedNumber(target: number, duration = 800): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);
  const rafRef = useRef<number | null>(null);
  const mountedRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    const from = mountedRef.current ? currentRef.current : 0;
    mountedRef.current = true;
    if (from === target) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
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
