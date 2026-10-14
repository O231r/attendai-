'use server';

/**
 * Leave server actions (FR-5.1, FR-5.2).
 * Decisions go through the `decide_leave()` database
 * function so balance deduction is atomic (Section 4.1).
 */
import { createServer } from '@/lib/supabase/server';
import { isUuid } from '@/lib/auth/routing';
import { todayInZone } from '@/lib/dates';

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
      .select('company_id')
      .eq('id', auth.user.id)
      .single();
  if (profileError || !profile?.company_id) {
    throw new Error('profile_missing');
  }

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
  void todayInZone(); // keep timezone helper referenced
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
  return data;
}
