/**
 * Shared, data-only summary used by the Local Mode assistant and by
 * tests. Kept separate from the keyword matcher so the fact summary
 * cannot start inventing numbers.
 */
import type { DemoState } from '@/lib/demo/seed';

export function deliverySummary(state: DemoState, locale: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const pendingLeaves = state.leaves.filter((leave) => leave.status === 'pending');
  const confirmedToday = state.attendance.filter(
    (log) => log.work_date === today && log.check_in_at
  ).length;
  const unpaidBills = state.bills.filter(
    (bill) => bill.status !== 'paid' && bill.due_date && bill.due_date < today
  ).length;

  if (locale === 'ar') {
    if (state.role === 'manager') {
      return `ملخص: ${confirmedToday} حضور اليوم، ${pendingLeaves.length} طلب إجازة معلّق، ${unpaidBills} فاتورة متأخرة. يمكنك سؤالي عن الحضور، الإجازات، العقود أو الرواتب.`;
    }
    return `ملخص: رصيد إجازتك ${state.profile.leave_balance ?? 0} يومًا. يمكنك سؤالي عن دوامك، إجازاتك أو آخر كشف راتب.`;
  }

  if (state.role === 'manager') {
    return `Snapshot: ${confirmedToday} checked in today, ${pendingLeaves.length} pending leave request(s), ${unpaidBills} overdue bill(s). Ask me about attendance, leave, contracts or payroll.`;
  }
  return `Snapshot: your annual leave balance is ${state.profile.leave_balance ?? 0} day(s). Ask me about your shift, leave or latest payslip.`;
}
