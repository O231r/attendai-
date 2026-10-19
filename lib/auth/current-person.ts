'use client';

import { useSession } from '@/lib/auth/session-context';
import { useDemo } from '@/lib/demo/context';
import type { Company, Employee } from '@/lib/supabase/types';

/**
 * The signed-in person, from whichever mode is active.
 *
 * `useSession()` only knows about Supabase, so in Demo Mode it is
 * null — reading the demo store as well lets headers and lists
 * show the same avatar/logo in both modes.
 */
export function useCurrentPerson(): {
  profile: Employee | null;
  company: Company | null;
  mode: 'demo' | 'live';
} {
  const { profile: liveProfile } = useSession();
  const { demo } = useDemo();

  if (demo) {
    return {
      profile: demo.profile,
      company: demo.company,
      mode: 'demo',
    };
  }
  return { profile: liveProfile, company: null, mode: 'live' };
}