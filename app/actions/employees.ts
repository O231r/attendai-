'use server';

/**
 * Creating and editing employees (FR-1.4, FR-7.1).
 *
 * Two very different operations hide behind one action:
 *
 *  - EDITING an existing row is a plain RLS-protected UPDATE. The
 *    database enforces "same company, manager only" and a trigger
 *    blocks changing `company_id` or escalating to `owner`.
 *
 *  - CREATING a row needs the service role, because `employees.id`
 *    IS the Supabase auth user id: you cannot invent a person. So
 *    we create the auth user first, and `handle_new_user()` builds
 *    their `employees` row with the correct company_id. The trigger
 *    deliberately forces role='employee' (metadata is
 *    attacker-controlled), so the manager's chosen role is applied
 *    afterwards, here, with the service role — from the server,
 *    after verifying the caller is really a manager of this
 *    company.
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createInvitedUser } from '@/lib/auth/invite.server';
import { createServer, createServiceRoleClient } from '@/lib/supabase/server';

const EmployeeInput = z.object({
  id: z.string().uuid().nullable(),
  full_name: z.string().trim().min(1, 'required_field').max(120),
  full_name_ar: z.string().trim().max(120).nullable(),
  email: z.string().trim().email('invalid_email').max(200),
  phone: z.string().trim().max(40).nullable(),
  department: z.string().trim().max(120).nullable(),
  position: z.string().trim().max(120).nullable(),
  role: z.enum(['owner', 'manager', 'employee']),
  status: z.enum(['active', 'inactive', 'terminated']),
  // Only used when creating: the first sign-in password.
  password: z.string().min(8, 'password_short').max(72).optional(),
});

export type EmployeeInput = z.infer<typeof EmployeeInput>;

/** Resolves the caller and proves they may manage this company. */
async function requireManager() {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('unauthorized');

  const { data: me } = await supabase
    .from('employees')
    .select('id, role, company_id')
    .eq('id', user.id)
    .single();
  if (!me || (me.role !== 'owner' && me.role !== 'manager')) {
    throw new Error('forbidden');
  }
  return { supabase, me };
}

export async function saveEmployee(raw: unknown): Promise<void> {
  const input = EmployeeInput.parse(raw);
  const { supabase, me } = await requireManager();

  // Only the owner may hand out the owner role. Enforced here so the
  // error is legible, and by the trigger so it cannot be bypassed.
  if (input.role === 'owner' && me.role !== 'owner') {
    throw new Error('forbidden');
  }

  if (input.id) {
    const { error } = await supabase
      .from('employees')
      .update({
        full_name: input.full_name,
        full_name_ar: input.full_name_ar,
        email: input.email,
        phone: input.phone,
        department: input.department,
        position: input.position,
        status: input.status,
        role: input.role,
      })
      .eq('id', input.id);
    if (error) throw new Error(error.message);
    revalidatePath('/employees');
    return;
  }

  await createEmployee(input, me.company_id, { supabase, me });
  revalidatePath('/employees');
}

/**
 * Creates the auth user, lets the trigger provision the row, then
 * applies the fields the trigger intentionally ignores.
 *
 * The second step deliberately uses the CALLER's session, not the
 * service role: the row already belongs to the manager's company,
 * so the ordinary UPDATE policy allows it — and
 * `guard_employee_update()` still blocks handing out the `owner`
 * role to anyone but an owner. Doing it with the service role
 * instead would route around that guard entirely.
 */
async function createEmployee(
  input: EmployeeInput,
  companyId: string,
  caller: Awaited<ReturnType<typeof requireManager>>
): Promise<void> {
  const admin = createServiceRoleClient();

  const { data, error } = await createInvitedUser(admin, companyId, input.email, {
    full_name: input.full_name,
    full_name_ar: input.full_name_ar,
    phone: input.phone,
    department: input.department,
    position: input.position,
  }, input.password);
  if (error) {
    // "already registered" is a user error, not a crash.
    throw new Error(
      /already|registered|exists/i.test(error.message)
        ? 'email_taken'
        : 'unexpected'
    );
  }

  const newId = data.user?.id;
  if (!newId) throw new Error('unexpected');

  const { error: updErr } = await caller.supabase
    .from('employees')
    .update({ role: input.role, status: input.status })
    .eq('id', newId)
    .eq('company_id', companyId);
  if (updErr) throw new Error(updErr.message);
}

/** Toggles a person's status without opening the full form. */
export async function setEmployeeStatus(
  employeeId: string,
  status: 'active' | 'inactive' | 'terminated'
): Promise<void> {
  const supabase = await requireManager().then((r) => r.supabase);
  const { error } = await supabase
    .from('employees')
    .update({ status })
    .eq('id', employeeId);
  if (error) throw new Error(error.message);
  revalidatePath('/employees');
}

/** Changes what someone can see. */
export async function setEmployeeRole(
  employeeId: string,
  role: 'owner' | 'manager' | 'employee'
): Promise<void> {
  const { supabase, me } = await requireManager();
  // Only an owner can mint an owner; a manager may only move
  // people between the two roles below it.
  if (role === 'owner' && me.role !== 'owner') throw new Error('forbidden');
  const { error } = await supabase
    .from('employees')
    .update({ role })
    .eq('id', employeeId);
  if (error) throw new Error(error.message);
  revalidatePath('/employees');
}