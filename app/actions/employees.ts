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
  // Salary fields (SAR/month). Managers/owners only — enforced
  // again by the database guard (no self-raise, no editing the
  // owner's salary as a manager). `null` clears the base salary.
  base_salary: z.number().min(0).max(999_999_999).nullable().optional(),
  housing_allowance: z.number().min(0).max(999_999_999).nullable().optional(),
  transport_allowance: z.number().min(0).max(999_999_999).nullable().optional(),
  other_allowance: z.number().min(0).max(999_999_999).nullable().optional(),
});

/** The DB guard raises `forbidden_field_change` for protected
 *  fields (own salary, owner's salary as manager, …). Map it to
 *  a stable code the client translates instead of leaking SQL. */
function employeeDbError(error: { message: string }): Error {
  return new Error(
    /forbidden_field_change/.test(error.message)
      ? 'forbidden_field_change'
      : error.message
  );
}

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
    // Resolve the target inside the caller's company first:
    // editing must never touch another tenant's row, and the
    // optional password reset needs the target's current role.
    const { data: target, error: targetError } = await supabase
      .from('employees')
      .select('id, company_id, role')
      .eq('id', input.id)
      .maybeSingle();
    if (
      targetError ||
      !target ||
      target.company_id !== me.company_id
    ) {
      throw new Error('employee_missing');
    }

    // Optional password reset on edit (blank = keep current).
    // Only the account owner may change the owner's password;
    // managers may reset everyone else in their company. Done
    // before the row update so a rejected password leaves the
    // record untouched.
    if (input.password) {
      if (target.role === 'owner' && me.id !== target.id) {
        throw new Error('cannot_change_owner_password');
      }
      const admin = createServiceRoleClient();
      const { error: pwError } = await admin.auth.admin.updateUserById(
        input.id,
        { password: input.password }
      );
      if (pwError) {
        throw new Error(
          /password/i.test(pwError.message)
            ? 'password_short'
            : 'unexpected'
        );
      }
    }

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
        // Salary: only sent when the form provided the fields;
        // the DB guard still blocks self-raises and managers
        // editing the owner's salary.
        ...(input.base_salary !== undefined
          ? { base_salary: input.base_salary }
          : {}),
        ...(input.housing_allowance !== undefined
          ? { housing_allowance: input.housing_allowance ?? 0 }
          : {}),
        ...(input.transport_allowance !== undefined
          ? { transport_allowance: input.transport_allowance ?? 0 }
          : {}),
        ...(input.other_allowance !== undefined
          ? { other_allowance: input.other_allowance ?? 0 }
          : {}),
      })
      .eq('id', input.id)
      .eq('company_id', me.company_id);
    if (error) throw employeeDbError(error);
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
    .update({
      role: input.role,
      status: input.status,
      ...(input.base_salary !== undefined
        ? { base_salary: input.base_salary }
        : {}),
      ...(input.housing_allowance !== undefined
        ? { housing_allowance: input.housing_allowance ?? 0 }
        : {}),
      ...(input.transport_allowance !== undefined
        ? { transport_allowance: input.transport_allowance ?? 0 }
        : {}),
      ...(input.other_allowance !== undefined
        ? { other_allowance: input.other_allowance ?? 0 }
        : {}),
    })
    .eq('id', newId)
    .eq('company_id', companyId);
  if (updErr) throw employeeDbError(updErr);
}

type ManagerContext = Awaited<ReturnType<typeof requireManager>>;

/** Loads a target employee inside the caller's company, or throws. */
async function loadManagedTarget(
  ctx: ManagerContext,
  employeeId: string
): Promise<{ id: string; company_id: string | null; role: string; status: string }> {
  const targetId = z.string().uuid().parse(employeeId);
  const { data: target, error } = await ctx.supabase
    .from('employees')
    .select('id, company_id, role, status')
    .eq('id', targetId)
    .maybeSingle();
  if (error || !target || target.company_id !== ctx.me.company_id) {
    throw new Error('employee_missing');
  }
  return target;
}

/**
 * Guards shared by termination and hard deletion: nobody removes
 * their own account here, a non-owner never touches the owner,
 * and the company's last active owner can never be removed
 * (the company would be left with nobody able to administer it).
 */
async function assertCanRemove(
  ctx: ManagerContext,
  target: { id: string; role: string },
  kind: 'terminate' | 'delete'
): Promise<void> {
  if (target.id === ctx.me.id) {
    throw new Error(
      kind === 'delete' ? 'cannot_delete_self' : 'cannot_terminate_self'
    );
  }
  if (target.role === 'owner') {
    if (ctx.me.role !== 'owner') throw new Error('owner_protected');
    const { count } = await ctx.supabase
      .from('employees')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', ctx.me.company_id)
      .eq('role', 'owner')
      .eq('status', 'active');
    if ((count ?? 0) <= 1) throw new Error('last_owner_protected');
  }
}

/** Toggles a person's status without opening the full form. */
export async function setEmployeeStatus(
  employeeId: string,
  status: 'active' | 'inactive' | 'terminated'
): Promise<void> {
  const ctx = await requireManager();
  const target = await loadManagedTarget(ctx, employeeId);
  if (status === 'terminated') {
    await assertCanRemove(ctx, target, 'terminate');
  }
  const { error } = await ctx.supabase
    .from('employees')
    .update({ status })
    .eq('id', target.id)
    .eq('company_id', ctx.me.company_id);
  if (error) throw new Error(error.message);
  revalidatePath('/employees');
}

/**
 * Soft removal: the person becomes `terminated`. The row, the
 * login account, history and payroll survive; reactivation is
 * just setting the status back to `active`.
 */
export async function terminateEmployee(employeeId: string): Promise<void> {
  const ctx = await requireManager();
  const target = await loadManagedTarget(ctx, employeeId);
  await assertCanRemove(ctx, target, 'terminate');
  const { error } = await ctx.supabase
    .from('employees')
    .update({ status: 'terminated' })
    .eq('id', target.id)
    .eq('company_id', ctx.me.company_id);
  if (error) throw new Error(error.message);
  revalidatePath('/employees');
}

/**
 * Hard removal: deletes the auth user (which cascades to the
 * employee row and their attendance, leave, contracts, payslips,
 * breaks and assignments) so the person can no longer sign in.
 * Irreversible — the UI confirms separately from termination.
 *
 * Two foreign keys point at employees WITHOUT cascade and are
 * nulled first, or the cascade would be rejected: leave
 * decisions (`decided_by`) and direct reports (`manager_id`).
 */
export async function deleteEmployee(employeeId: string): Promise<void> {
  const ctx = await requireManager();
  const target = await loadManagedTarget(ctx, employeeId);
  await assertCanRemove(ctx, target, 'delete');

  const admin = createServiceRoleClient();
  const { error: detachError } = await admin
    .from('leave_requests')
    .update({ decided_by: null })
    .eq('decided_by', target.id)
    .eq('company_id', ctx.me.company_id);
  if (detachError) throw new Error('unexpected');
  const { error: reportsError } = await admin
    .from('employees')
    .update({ manager_id: null })
    .eq('manager_id', target.id)
    .eq('company_id', ctx.me.company_id);
  if (reportsError) throw new Error('unexpected');

  const { error } = await admin.auth.admin.deleteUser(target.id);
  if (error) throw new Error('unexpected');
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