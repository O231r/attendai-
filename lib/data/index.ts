import { cookies } from 'next/headers';

/**
 * Demo Mode detection for Server Components (Section 6).
 * The cookie is set client-side when a demo is entered and is the
 * single source of truth for which data layer a page renders from.
 */
export async function isDemoMode(): Promise<boolean> {
  const cookieStore = await cookies();
  const value = cookieStore.get('attendai_demo')?.value;
  return value === 'employee' || value === 'manager' || value === 'owner';
}

export async function demoRole(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get('attendai_demo')?.value ?? null;
}
