'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEMO_STORAGE_KEY,
  enterDemo,
  getDemoState,
  leaveDemo,
  updateDemo,
} from './store';
import type { DemoRole, DemoState } from './seed';

interface DemoContextValue {
  demo: DemoState | null;
  isDemo: boolean;
  /**
   * False during SSR and the first client render, true after
   * the store has been read from localStorage. Demo screens
   * must wait for this — the store does not exist on the
   * server, so rendering it during SSR/hydration would
   * throw DEMO_NOT_ACTIVE and mismatch the markup.
   */
  mounted: boolean;
  enterDemo: (role: DemoRole) => DemoState;
  leaveDemo: () => void;
  refreshDemo: () => void;
  updateDemo: (fn: (state: DemoState) => DemoState) => DemoState;
}

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [demo, setDemo] = useState<DemoState | null>(null);
  const [mounted, setMounted] = useState(false);

  // Read the store after mount only (see `mounted` docs above).
  useEffect(() => {
    setDemo(getDemoState());
    setMounted(true);
  }, []);

  // Cross-tab sync: every write goes to localStorage, and the
  // `storage` event fires in every OTHER tab when it changes.
  // Without this listener a second tab only saw an action after
  // a manual reload (and a role switch looked like a re-login).
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === DEMO_STORAGE_KEY) {
        setDemo(getDemoState());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const enter = useCallback((role: DemoRole) => {
    const state = enterDemo(role);
    setDemo(state);
    setMounted(true);
    return state;
  }, []);

  const leave = useCallback(() => {
    leaveDemo();
    setDemo(null);
  }, []);

  const refresh = useCallback(() => {
    setDemo(getDemoState());
  }, []);

  const value = useMemo(
    () => ({
      demo,
      isDemo: demo !== null,
      mounted,
      enterDemo: enter,
      leaveDemo: leave,
      refreshDemo: refresh,
      updateDemo,
    }),
    [demo, mounted, enter, leave, refresh]
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoContextValue {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be used inside <DemoProvider>');
  return ctx;
}
