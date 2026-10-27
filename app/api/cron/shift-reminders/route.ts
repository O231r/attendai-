import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { addDaysIso, shiftTimeLabel } from '@/lib/shifts/rules';
import { todayInZone } from '@/lib/dates';
import { deliverToEmployee } from '@/lib/notifications/service';
import type { Employee, Shift, ShiftAssignment } from '@/lib/supabase/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get('authorization') ?? '';
  if (header === `Bearer ${secret}`) return true;
  return new URL(request.url).searchParams.get('secret') === secret;
}

type AssignmentWithRelations = ShiftAssignment & {
  shifts: Shift | null;
  employees: Employee | null;
};

/**
 * Daily "shift tomorrow" reminder (Phase 5).
 *
 * Same auth model as the renewal cron. Dedupe keys are per
 * assignment, so re-running the job is safe.
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json(
      { ok: false, error: 'cron_secret_not_configured' },
      { status: 503 }
    );
  }
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return NextResponse.json({
      ok: true,
      skipped: 'supabase_service_role_not_configured',
    });
  }

  const supabase = createServiceRoleClient();
  const tomorrow = addDaysIso(todayInZone(), 1);
  const { data, error } = await supabase
    .from('shift_assignments')
    .select('*, shifts(*), employees(*)')
    .eq('work_date', tomorrow)
    .limit(5_000);
  if (error) {
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: 500 }
    );
  }

  const assignments = (data ?? []) as AssignmentWithRelations[];
  let sent = 0;
  let skipped = 0;
  for (const assignment of assignments) {
    if (!assignment.employees || assignment.employees.status !== 'active') {
      skipped += 1;
      continue;
    }
    if (!assignment.shifts) {
      skipped += 1;
      continue;
    }
    const employee = assignment.employees;
    const shift = assignment.shifts;
    try {
      const result = await deliverToEmployee({
        employee,
        kind: 'shift_reminder',
        title: 'Shift tomorrow',
        body: `${shift.name}: ${shiftTimeLabel(shift)} on ${tomorrow}.`,
        dedupeKey: `shift-reminder:${assignment.id}`,
        whatsapp: true,
      });
      if (result.inApp || result.whatsapp === 'sent') sent += 1;
      else skipped += 1;
    } catch (notificationError) {
      console.error('shift_reminder_failed', notificationError);
      skipped += 1;
    }
  }

  return NextResponse.json({
    ok: true,
    date: tomorrow,
    assignments: assignments.length,
    sent,
    skipped,
  });
}
