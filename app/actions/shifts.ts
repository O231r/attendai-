'use server';

/**
 * Shift planner write actions (FR-4.1–4.3).
 *
 * RLS already limits writes to managers, but the rules are checked
 * again here so the browser gets a clear error instead of a generic
 * permission failure, and so a leave overlap is rejected before the
 * database trigger has to raise.
 */
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createServer } from '@/lib/supabase/server';
import {
  approvedLeaveOnDate,
  shiftConflicts,
  shiftCrossesMidnight,
  timeToMinutes,
} from '@/lib/shifts/rules';

const ShiftInput = z.object({
  name: z.string().trim().min(1).max(80),
  start_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  end_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  grace_minutes: z.number().int().min(0).max(120),
});

const AssignInput = z.object({
  employee_id: z.string().uuid(),
  shift_id: z.string().uuid(),
  branch_id: z.string().uuid().nullable(),
  work_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

async function managerContext() {
  const supabase = await createServer();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('unauthorized');
  const { data: profile, error } = await supabase
    .from('employees')
    .select('id, company_id, role')
    .eq('id', user.id)
    .single();
  if (error || !profile?.company_id) throw new Error('profile_missing');
  if (profile.role !== 'owner' && profile.role !== 'manager') {
    throw new Error('not_manager');
  }
  return { supabase, profile };
}

/**
 * Maps the one database failure the manager can act on —
 * missing table privileges on a deployed project (see
 * migration 012) — to a stable code the planner translates
 * into plain language instead of the generic toast.
 */
function dbError(error: { message: string }): Error {
  return new Error(
    /permission denied/i.test(error.message)
      ? 'permission_denied'
      : error.message
  );
}

function refresh(): void {
  revalidatePath('/shifts');
  revalidatePath('/dashboard');
  revalidatePath('/home');
}

export async function createShift(input: unknown) {
  const parsed = ShiftInput.parse(input);
  if (timeToMinutes(parsed.start_time) === timeToMinutes(parsed.end_time)) {
    throw new Error('invalid_shift_time');
  }
  const { supabase, profile } = await managerContext();
  const { data, error } = await supabase
    .from('shifts')
    .insert({
      company_id: profile.company_id,
      name: parsed.name,
      start_time: parsed.start_time,
      end_time: parsed.end_time,
      grace_minutes: parsed.grace_minutes,
      crosses_midnight: shiftCrossesMidnight(
        parsed.start_time,
        parsed.end_time
      ),
    })
    .select()
    .single();
  if (error) throw dbError(error);
  refresh();
  return data;
}

export async function deleteShift(id: string) {
  const shiftId = z.string().uuid().parse(id);
  const { supabase, profile } = await managerContext();

  const { count, error: countError } = await supabase
    .from('shift_assignments')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', profile.company_id)
    .eq('shift_id', shiftId);
  if (countError) throw dbError(countError);
  if ((count ?? 0) > 0) throw new Error('shift_in_use');

  const { error } = await supabase
    .from('shifts')
    .delete()
    .eq('company_id', profile.company_id)
    .eq('id', shiftId);
  if (error) throw dbError(error);
  refresh();
}

export async function assignShift(input: unknown) {
  const parsed = AssignInput.parse(input);
  const { supabase, profile } = await managerContext();

  const [{ data: employee }, { data: shift }, { data: leaveRows }] =
    await Promise.all([
      supabase
        .from('employees')
        .select('id,status')
        .eq('company_id', profile.company_id)
        .eq('id', parsed.employee_id)
        .maybeSingle(),
      supabase
        .from('shifts')
        .select('id')
        .eq('company_id', profile.company_id)
        .eq('id', parsed.shift_id)
        .maybeSingle(),
      supabase
        .from('leave_requests')
        .select('*')
        .eq('company_id', profile.company_id)
        .eq('employee_id', parsed.employee_id)
        .eq('status', 'approved')
        .lte('start_date', parsed.work_date)
        .gte('end_date', parsed.work_date)
        .limit(1),
    ]);

  if (!employee) throw new Error('employee_missing');
  if (!shift) throw new Error('shift_missing');
  if (parsed.branch_id) {
    const { data: branch } = await supabase
      .from('branches')
      .select('id')
      .eq('company_id', profile.company_id)
      .eq('id', parsed.branch_id)
      .maybeSingle();
    if (!branch) throw new Error('branch_missing');
  }
  if (approvedLeaveOnDate(parsed.employee_id, parsed.work_date, leaveRows ?? [])) {
    throw new Error('leave_overlap');
  }

  const { data: existing } = await supabase
    .from('shift_assignments')
    .select('id')
    .eq('company_id', profile.company_id)
    .eq('employee_id', parsed.employee_id)
    .eq('work_date', parsed.work_date)
    .maybeSingle();

  const conflicts = shiftConflicts({
    employee,
    shift,
    workDate: parsed.work_date,
    leaves: leaveRows ?? [],
    assignments: [],
  }).filter((conflict) => conflict !== 'double_assignment');
  if (conflicts.length > 0) throw new Error(conflicts[0]);

  if (existing) {
    const { error } = await supabase
      .from('shift_assignments')
      .update({
        shift_id: parsed.shift_id,
        branch_id: parsed.branch_id,
      })
      .eq('id', existing.id)
      .eq('company_id', profile.company_id);
    if (error) throw dbError(error);
  } else {
    const { error } = await supabase.from('shift_assignments').insert({
      company_id: profile.company_id,
      employee_id: parsed.employee_id,
      shift_id: parsed.shift_id,
      branch_id: parsed.branch_id,
      work_date: parsed.work_date,
    });
    if (error) throw dbError(error);
  }

  refresh();
}

export async function removeAssignment(id: string) {
  const assignmentId = z.string().uuid().parse(id);
  const { supabase, profile } = await managerContext();
  const { error } = await supabase
    .from('shift_assignments')
    .delete()
    .eq('id', assignmentId)
    .eq('company_id', profile.company_id);
  if (error) throw dbError(error);
  refresh();
}
