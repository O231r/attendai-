'use server';

/**
 * Leave server actions (FR-5.1, FR-5.2).
 * Decisions go through the `decide_leave()` database
 * function so balance deduction is atomic (Section 4.1).
 */
import { createServer } from '@/lib/supabase/server';
import { isUuid } from '@/lib/auth/routing';
import { validateLeaveRequest } from '@/lib/leave/rules';
import {
  deliverToEmployee,
  deliverToManagers,
} from '@/lib/notifications/service';
import type { Company, Employee, LeaveRequest } from '@/lib/supabase/types';

const LEAVE_TYPES = [
  'annual',
  'sick',
  'unpaid',
  'marriage',
  'bereavement',
  'maternity',
  'hajj',
  'exam',
  'other',
] as const;

export async function requestLeave(input: {
  type: (typeof LEAVE_TYPES)[number];
  start_date: string;
  end_date: string;
  days: number;
  reason: string | null;
}) {
  if (!LEAVE_TYPES.includes(input.type)) {
    throw new Error('invalid_leave_type');
  }
  if (!input.start_date || !input.end_date) {
    throw new Error('invalid_dates');
  }
  if (!(input.days > 0 && input.days <= 365)) {
    throw new Error('invalid_days');
  }

  const supabase = await createServer();
  const { data: auth, error: authError } =
    await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error('unauthorized');

  const { data: profile, error: profileError } =
    await supabase
      .from('employees')
      .select('*')
      .eq('id', auth.user.id)
      .single();
  if (profileError || !profile?.company_id) {
    throw new Error('profile_missing');
  }

  const { data: leaves, error: leavesError } = await supabase
    .from('leave_requests')
    .select('*')
    .eq('employee_id', auth.user.id);
  if (leavesError) throw new Error(leavesError.message);

  const validation = validateLeaveRequest({
    employeeId: auth.user.id,
    type: input.type,
    startDate: input.start_date,
    endDate: input.end_date,
    days: input.days,
    balance: profile.leave_balance,
    leaves: (leaves ?? []) as LeaveRequest[],
  });
  if (!validation.ok) throw new Error(validation.problems[0]);

  const { data, error } = await supabase
    .from('leave_requests')
    .insert({
      company_id: profile.company_id,
      employee_id: auth.user.id,
      type: input.type,
      start_date: input.start_date,
      end_date: input.end_date,
      days: input.days,
      reason: input.reason,
      status: 'pending',
    })
    .select()
    .single();

  if (error) throw new Error(error.message);

  // Notifications are best-effort: a WhatsApp outage must not undo a
  // valid leave request. The in-app row is inserted by the service.
  void deliverToManagers({
    companyId: profile.company_id,
    kind: 'leave_request',
    title: 'Leave request pending',
    body: `${profile.full_name ?? profile.email ?? 'An employee'} requested ${
      input.days
    } day(s) of ${input.type} leave (${input.start_date} – ${
      input.end_date
    }).`,
    dedupeKey: `leave-request:${data.id}`,
    whatsapp: true,
  }).catch((notificationError) => {
    console.error('leave_request_notification_failed', notificationError);
  });

  return data;
}

export async function decideLeave(
  id: string,
  approve: boolean,
  note: string | null
) {
  // FR-5.4 AC: ids are always UUIDs — never integers.
  if (!isUuid(id)) throw new Error('invalid_id');

  const supabase = await createServer();
  const { data, error } = await supabase.rpc('decide_leave', {
    p_id: id,
    p_approve: approve,
    p_note: note,
  });
  if (error) throw new Error(error.message);

  // `decide_leave()` already wrote the in-app row in the same
  // transaction. Send only the optional WhatsApp copy here.
  const leave = data as LeaveRequest | null;
  if (leave) {
    const [{ data: employee }, { data: company }] = await Promise.all([
      supabase.from('employees').select('*').eq('id', leave.employee_id).single(),
      supabase.from('companies').select('id,settings').eq('id', leave.company_id).single(),
    ]);
    if (employee) {
      void deliverToEmployee({
        employee: employee as Employee,
        company: company as Pick<Company, 'id' | 'settings'> | null,
        kind: 'leave_decision',
        title: approve ? 'Leave approved' : 'Leave rejected',
        body: `${leave.start_date} – ${leave.end_date}${
          note ? `: ${note}` : ''
        }`,
        dedupeKey: `leave-decision:${leave.id}`,
        whatsapp: true,
        inApp: false,
      }).catch((notificationError) => {
        console.error('leave_decision_notification_failed', notificationError);
      });
    }
  }

  return data;
}
