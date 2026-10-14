/**
 * Auth-routing helpers.
 *
 * Spec FR-1.2: role-based routing where the role is ALWAYS read from the
 * `employees` table (bug #6 in ATTENDAI_SPEC.md Section 8). These pure
 * helpers are unit-tested in tests/auth-routing.test.ts.
 */

export type AppRole = 'owner' | 'manager' | 'employee';

/** Where a signed-in user should land, based on their DB role. */
export function resolveRouteForRole(role: AppRole | string | null | undefined): string {
  if (role === 'employee') return '/home';
  if (role === 'manager' || role === 'owner') return '/dashboard';
  return '/login';
}

export function isManagerRole(role: AppRole | string | null | undefined): boolean {
  return role === 'owner' || role === 'manager';
}

/**
 * Bug #12 guard: ids in this app are always UUIDs. Never send integers where a
 * UUID is expected. Use this to validate before any approve/reject/lookup call.
 */
export function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

/** Parse a Supabase RPC error code into a stable app-level error key. */
export function rpcErrorKey(error: unknown): string {
  const code = (error as { code?: string })?.code;
  if (code && code !== 'P0001') return 'unexpected';
  const message = (error as { message?: string })?.message ?? '';
  // Supabase raises the exception text (e.g. "outside_geofence") inside the message.
  const known = [
    'outside_geofence',
    'gps_accuracy_poor',
    'gps_accuracy_invalid',
    'already_checked_in',
    'not_checked_in',
    'already_checked_out',
    'profile_missing',
    'company_missing',
    'branch_missing',
    'no_open_break',
    'break_exists',
    'break_too_long',
    'insufficient_balance',
    'not_manager',
    'leave_not_pending',
  ] as const;
  for (const key of known) {
    if (message.includes(key)) return key;
  }
  return 'unexpected';
}
