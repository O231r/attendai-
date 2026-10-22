/**
 * Merging a freshly computed draft with what is already stored.
 *
 * A payroll run has two lives: the numbers the engine computes from
 * this month's attendance, and the row a manager already approved.
 * An approved or paid row must never be silently overwritten by a
 * later recompute — that is how someone gets paid a different amount
 * than the one that was signed off. This module makes that boundary
 * explicit and testable.
 */
import type { Payslip } from '@/lib/supabase/types';
import type { PayslipDraft, PayrollWarning } from '@/lib/payroll/calculate';
import { round2 } from '@/lib/payroll/calculate';

export type PayrollRowStatus = 'none' | 'draft' | 'approved' | 'paid';

export interface PayrollRow extends PayslipDraft {
  status: PayrollRowStatus;
  payslipId: string | null;
  paidAt: string | null;
  /**
   * A draft whose stored amounts no longer match the recomputed
   * ones — attendance or leave changed after it was generated.
   */
  stale: boolean;
}

function keys(employeeId: string, periodMonth: string): string {
  return `${employeeId}|${periodMonth}`;
}

/**
 * `computed` is today's truth; `saved` is what has been signed off.
 *
 * Rows that exist only in `saved` are kept, not dropped: an employee
 * who has since left still has a payslip in the history, and hiding
 * it would make the month's total disagree with the bank transfer.
 */
export function mergePayroll(
  computed: PayslipDraft[],
  saved: Payslip[],
  nameFor?: (employeeId: string) => string | null | undefined
): PayrollRow[] {
  const savedByKey = new Map<string, Payslip>();
  for (const p of saved) savedByKey.set(keys(p.employee_id, p.period_month), p);

  const used = new Set<string>();
  const rows: PayrollRow[] = [];

  for (const draft of computed) {
    const key = keys(draft.employeeId, draft.periodMonth);
    const existing = savedByKey.get(key);

    if (!existing) {
      rows.push({
        ...draft,
        status: 'none',
        payslipId: null,
        paidAt: null,
        stale: false,
      });
      continue;
    }

    used.add(key);
    const stale =
      existing.status === 'draft' &&
      (Number(existing.base) !== draft.base ||
        Number(existing.allowances) !== draft.allowances ||
        Number(existing.overtime) !== draft.overtime ||
        Number(existing.deductions) !== draft.deductions ||
        Number(existing.gosi_employee) !== draft.gosiEmployee ||
        Number(existing.net) !== draft.net);

    rows.push({
      ...draft,
      // Stored values win once signed off; a draft shows the stored
      // value too, with `stale` telling the manager it moved.
      base: Number(existing.base ?? draft.base),
      allowances: Number(existing.allowances ?? draft.allowances),
      overtime: Number(existing.overtime ?? draft.overtime),
      deductions: Number(existing.deductions ?? draft.deductions),
      gosiEmployee: Number(existing.gosi_employee ?? draft.gosiEmployee),
      net: Number(existing.net ?? draft.net),
      // The day counts are part of the snapshot for the same reason
      // the money is: a paid payslip must still explain itself if
      // the attendance table changes afterwards.
      overtimeHours: Number(existing.overtime_hours ?? draft.overtimeHours),
      absentDays: existing.absent_days ?? draft.absentDays,
      unpaidLeaveDays:
        existing.unpaid_leave_days ?? draft.unpaidLeaveDays,
      paidLeaveDays: draft.paidLeaveDays,
      presentDays: existing.present_days ?? draft.presentDays,
      status: existing.status ?? 'draft',
      payslipId: existing.id,
      paidAt: existing.paid_at,
      stale,
    });
  }

  for (const p of saved) {
    const key = keys(p.employee_id, p.period_month);
    if (used.has(key)) continue;
    if (!computed.some((d) => d.periodMonth === p.period_month)) continue;

    // A saved payslip with no draft counterpart (the employee has
    // since been terminated, or was removed from the run). The
    // caller can supply the name from its employee list; without it
    // the row still shows, so a total is never silently short.
    rows.push({
      employeeId: p.employee_id,
      employeeName:
        nameFor?.(p.employee_id) ?? p.employee_id.slice(0, 8) + '…',
      periodMonth: p.period_month,
      base: Number(p.base ?? 0),
      allowances: Number(p.allowances ?? 0),
      overtime: Number(p.overtime ?? 0),
      deductions: Number(p.deductions ?? 0),
      gosiEmployee: Number(p.gosi_employee ?? 0),
      net: Number(p.net ?? 0),
      overtimeHours: Number(p.overtime_hours ?? 0),
      absentDays: p.absent_days ?? 0,
      unpaidLeaveDays: p.unpaid_leave_days ?? 0,
      paidLeaveDays: 0,
      presentDays: p.present_days ?? 0,
      warnings: [] as PayrollWarning[],
      status: p.status ?? 'draft',
      payslipId: p.id,
      paidAt: p.paid_at,
      stale: false,
    });
  }

  return rows.sort((a, b) => a.employeeName.localeCompare(b.employeeName));
}

/** Totals for the rows actually shown, regardless of status. */
export function rowTotals(rows: PayrollRow[]): {
  base: number;
  allowances: number;
  overtime: number;
  deductions: number;
  gosiEmployee: number;
  net: number;
} {
  return rows.reduce(
    (sum, r) => ({
      base: round2(sum.base + r.base),
      allowances: round2(sum.allowances + r.allowances),
      overtime: round2(sum.overtime + r.overtime),
      deductions: round2(sum.deductions + r.deductions),
      gosiEmployee: round2(sum.gosiEmployee + r.gosiEmployee),
      net: round2(sum.net + r.net),
    }),
    {
      base: 0,
      allowances: 0,
      overtime: 0,
      deductions: 0,
      gosiEmployee: 0,
      net: 0,
    }
  );
}

/**
 * Turn a stored payslip into a display row, for pages that only have
 * the payslip (the employee's own profile) and not a computed draft.
 * The day counts come from the stored snapshot, never from a
 * recomputation, so an old payslip still explains itself.
 */
export function rowFromPayslip(
  payslip: Payslip,
  employeeName: string
): PayrollRow {
  return {
    employeeId: payslip.employee_id,
    employeeName,
    periodMonth: payslip.period_month,
    base: Number(payslip.base ?? 0),
    allowances: Number(payslip.allowances ?? 0),
    overtime: Number(payslip.overtime ?? 0),
    deductions: Number(payslip.deductions ?? 0),
    gosiEmployee: Number(payslip.gosi_employee ?? 0),
    net: Number(payslip.net ?? 0),
    overtimeHours: Number(payslip.overtime_hours ?? 0),
    absentDays: payslip.absent_days ?? 0,
    unpaidLeaveDays: payslip.unpaid_leave_days ?? 0,
    paidLeaveDays: 0,
    presentDays: payslip.present_days ?? 0,
    warnings: [],
    status: payslip.status ?? 'draft',
    payslipId: payslip.id,
    paidAt: payslip.paid_at,
    stale: false,
  };
}

/** Counts by status, for the review header. */
export function payrollCounts(rows: PayrollRow[]): Record<PayrollRowStatus, number> {
  const counts: Record<PayrollRowStatus, number> = {
    none: 0,
    draft: 0,
    approved: 0,
    paid: 0,
  };
  for (const r of rows) counts[r.status] += 1;
  return counts;
}
