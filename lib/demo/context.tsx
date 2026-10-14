'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  enterDemo,
  exitDemo,
  getDemoState,
  updateDemo,
} from './store';
import type { DemoRole, DemoState } from './seed';

interface DemoContextValue {
  demo: DemoState | null;
  isDemo: boolean;
  enterDemo: (role: DemoRole) => DemoState;
  exitDemo: () => void;
  refreshDemo: () => void;
  updateDemo: (fn: (state: DemoState) => DemoState) => DemoState;
}

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: ReactNode }) {
  const [demo, setDemo] = useState<DemoState | null>(() => getDemoState());

  const enter = useCallback((role: DemoRole) => {
    const state = enterDemo(role);
    setDemo(state);
    return state;
  }, []);

  const exit = useCallback(() => {
    exitDemo();
    setDemo(null);
  }, []);

  const refresh = useCallback(() => {
    setDemo(getDemoState());
  }, []);

  const value = useMemo(
    () => ({
      demo,
      isDemo: demo !== null,
      enterDemo: enter,
      exitDemo: exit,
      refreshDemo: refresh,
      updateDemo,
    }),
    [demo, enter, exit, refresh]
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemo(): DemoContextValue {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be used inside <DemoProvider>');
  return ctx;
}
