'use client';

/**
 * Session + profile context with the auth-state guard from
 * ATTENDAI_SPEC.md FR-1.5 / Section 8 bug #5:
 *
 * - `INITIAL_SESSION` is handled explicitly.
 * - App launch happens ONCE per user id (guarded by
 *   `lastLaunchUserId`) — `onAuthStateChange` fires
 *   `SIGNED_IN` immediately after `INITIAL_SESSION`, so the
 *   second event for the same user is ignored.
 * - No app launch for unconfirmed emails.
 * - Real login always clears Demo Mode state (bug #7).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { clearDemoState, getDemoCookie, getDemoState, leaveDemo } from '@/lib/demo/store';
import { useRouter } from '@/lib/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type { Employee } from '@/lib/supabase/types';

interface SessionContextValue {
  ready: boolean;
  session: Session | null;
  profile: Employee | null;
  role: Employee['role'] | null;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    meta: Record<string, string>
  ) => Promise<{ session: Session | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Employee | null>(null);

  const fetchProfile = useCallback(
    async (userId: string) => {
      if (!configured) return;
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('employees')
          .select('*')
          .eq('id', userId)
          .limit(1)
          .single();
        if (error) throw error;
        setProfile(data);
      } catch {
        // No profile row yet (e.g. trigger failure) — the setup
        // wizard handles this case. Never swallow silently in
        // pages: they check `profile === null` explicitly.
        setProfile(null);
      }
    },
    [configured]
  );

  useEffect(() => {
    if (!configured) {
      setReady(true);
      return;
    }

    const supabase = createClient();
    let lastLaunchUserId: string | null = null;

    const launch = async (userId: string) => {
      await fetchProfile(userId);
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'INITIAL_SESSION') {
        const user = session?.user;
        if (user?.id && user.email_confirmed_at) {
          lastLaunchUserId = user.id;
          await launch(user.id);
        }
        setSession(session);
        setReady(true);
        return;
      }

      if (event === 'SIGNED_IN' && session?.user) {
        const user = session.user;
        setSession(session);
        // Double-launch guard (bug #5): INITIAL_SESSION already
        // launched for this user id.
        if (user.id === lastLaunchUserId) return;
        if (user.email_confirmed_at) {
          lastLaunchUserId = user.id;
          await launch(user.id);
        }
        return;
      }

      if (event === 'SIGNED_OUT') {
        lastLaunchUserId = null;
        setSession(null);
        setProfile(null);
      }
    });

    return () => subscription.unsubscribe();
  }, [configured, fetchProfile]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!configured) throw new Error('SUPABASE_NOT_CONFIGURED');
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;
      // Bug #7: real login always clears demo state so seeded
      // demo keys never collide with real UUIDs.
      clearDemoState();
      const { data } = await supabase.auth.getUser();
      if (data.user) await fetchProfile(data.user.id);
    },
    [configured, fetchProfile]
  );

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      meta: Record<string, string>
    ): Promise<{ session: Session | null }> => {
      if (!configured) throw new Error('SUPABASE_NOT_CONFIGURED');
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: meta },
      });
      if (error) throw error;
      clearDemoState();
      return { session: data.session ?? null };
    },
    [configured]
  );

  // Signs out of Supabase AND leaves Local Mode. Leaving the local
  // workspace must NOT delete the browser database: only Reset (or a
  // real cloud login) replaces it. A real Cloud sign-out still clears
  // any leftover local store.
  const signOut = useCallback(async () => {
    const wasLocal = getDemoCookie() !== null || getDemoState() !== null;
    if (configured) {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    if (wasLocal) {
      leaveDemo();
    } else {
      clearDemoState();
    }
    setSession(null);
    setProfile(null);
    router.replace('/login');
  }, [configured, router]);

  const resetPassword = useCallback(
    async (email: string) => {
      if (!configured) throw new Error('SUPABASE_NOT_CONFIGURED');
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${typeof window !== 'undefined' ? window.location.origin : ''}/reset`,
      });
      if (error) throw error;
    },
    [configured]
  );

  const value = useMemo(
    () => ({
      ready,
      session,
      profile,
      role: profile?.role ?? null,
      refreshProfile: () =>
        session?.user ? fetchProfile(session.user.id) : Promise.resolve(),
      signIn,
      signUp,
      signOut,
      resetPassword,
    }),
    [ready, session, profile, signIn, signUp, signOut, resetPassword, fetchProfile]
  );

  return (
    <SessionContext.Provider value={value}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
