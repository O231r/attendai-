import type { createServiceRoleClient } from '@/lib/supabase/server';

type Admin = ReturnType<typeof createServiceRoleClient>;

/**
 * Creates an auth user inside `companyId`. The pending_invites row is
 * what the handle_new_user() trigger trusts, so callers MUST have
 * checked that the requester manages that company.
 */
export async function createInvitedUser(
  admin: Admin,
  companyId: string,
  email: string,
  metadata: Record<string, unknown> = {},
  password?: string
) {
  const address = email.trim().toLowerCase();
  // `as never`: pending_invites is server-only and not in the client types.
  const invites = () => admin.from('pending_invites' as never);

  const { error: inviteError } = await invites().upsert({
    email: address,
    company_id: companyId,
  } as never);
  if (inviteError) throw new Error(inviteError.message);

  const result = await admin.auth.admin.createUser({
    email: address,
    email_confirm: true,
    password,
    user_metadata: metadata,
  });
  // The trigger consumes the row; remove it if no user was created.
  if (result.error) await invites().delete().eq('email', address);
  return result;
}
