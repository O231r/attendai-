import { describe, expect, it } from 'vitest';
import {
  mergePayroll,
  payrollCounts,
  rowFromPayslip,
  rowTotals,
} from '@/lib/payroll/rows';
import type { PayslipDraft } from '@/lib/payroll/calculate';
import type { Payslip } from '@/lib/supabase/types';

const PERIOD = '2026-10-01';

function draft(over: Partial<PayslipDraft> = {}): PayslipDraft {
  return {
    employeeId: 'emp-1',
    employeeName: 'Ahmed',
    periodMonth: PERIOD,
    base: 6000,
    allowances: 2000,
    overtime: 0,
    deductions: 0,
    gosiEmployee: 731.25,
    net: 7268.75,
    overtimeHours: 0,
    absentDays: 0,
    unpaidLeaveDays: 0,
    paidLeaveDays: 0,
    presentDays: 21,
    warnings: [],
    ...over,
  };
}

function saved(over: Partial<Payslip> = {}): Payslip {
  return {
    id: 'slip-1',
    company_id: 'co-1',
    employee_id: 'emp-1',
    period_month: PERIOD,
    base: 6000,
    allowances: 2000,
    overtime: 0,
    deductions: 0,
    gosi_employee: 731.25,
    net: 7268.75,
    present_days: 21,
    absent_days: 0,
    unpaid_leave_days: 0,
    overtime_hours: 0,
    status: 'draft',
    paid_at: null,
    ...over,
  };
}

describe('merging computed drafts with stored payslips', () => {
  it('shows a computed row as not generated when nothing is saved', () => {
    const [row] = mergePayroll([draft()], []);
    expect(row.status).toBe('none');
    expect(row.payslipId).toBeNull();
    expect(row.stale).toBe(false);
    expect(row.net).toBe(7268.75);
  });

  it('shows a saved draft and keeps its stored amounts', () => {
    const [row] = mergePayroll([draft()], [saved()]);
    expect(row.status).toBe('draft');
    expect(row.payslipId).toBe('slip-1');
    expect(row.stale).toBe(false);
  });

  it('flags a draft as out of date when attendance changed since it was generated', () => {
    const stored = saved({ net: 8000, deductions: 0 });
    const computed = draft({ deductions: 500, net: 6768.75 });
    const [row] = mergePayroll([computed], [stored]);

    expect(row.stale).toBe(true);
    // The stored figure wins until someone regenerates: that is the
    // number currently sitting in the review queue.
    expect(row.net).toBe(8000);
  });

  it('never marks an approved row stale, even when the numbers moved', () => {
    const stored = saved({ status: 'approved', net: 7000 });
    const [row] = mergePayroll([draft({ net: 6000 })], [stored]);
    expect(row.status).toBe('approved');
    expect(row.stale).toBe(false);
    // Signed-off amount, not the recomputed one.
    expect(row.net).toBe(7000);
  });

  it('keeps a saved payslip whose employee is no longer in the run', () => {
    const stored = saved({
      id: 'old-slip',
      employee_id: 'gone',
      status: 'paid',
      net: 5000,
      paid_at: '2026-11-01T00:00:00Z',
    });
    const rows = mergePayroll([draft()], [stored]);

    const gone = rows.find((r) => r.employeeId === 'gone');
    expect(gone).toBeDefined();
    expect(gone!.status).toBe('paid');
    expect(gone!.net).toBe(5000);
    // Two rows: the computed one and the historical one.
    expect(rows).toHaveLength(2);
  });

  it('ignores payslips for another period', () => {
    const other = saved({ period_month: '2026-09-01' });
    const rows = mergePayroll([draft()], [other]);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('none');
  });

  it('keeps the stored day counts on a signed-off payslip', () => {
    const stored = saved({
      status: 'paid',
      present_days: 20,
      absent_days: 1,
      overtime_hours: 3.5,
    });
    const [row] = mergePayroll(
      [draft({ presentDays: 22, absentDays: 0, overtimeHours: 0 })],
      [stored]
    );
    expect(row.presentDays).toBe(20);
    expect(row.absentDays).toBe(1);
    expect(row.overtimeHours).toBe(3.5);
  });

  it('names a saved-only row from the employee list when given one', () => {
    const stored = saved({
      id: 'old-slip',
      employee_id: 'gone',
      status: 'paid',
    });
    const rows = mergePayroll([draft()], [stored], (id) =>
      id === 'gone' ? 'Omar Ali' : undefined
    );
    expect(rows.find((r) => r.employeeId === 'gone')!.employeeName).toBe(
      'Omar Ali'
    );
  });

  it('sorts by employee name', () => {
    const rows = mergePayroll(
      [
        draft({ employeeId: 'b', employeeName: 'Zaid' }),
        draft({ employeeId: 'a', employeeName: 'Ahmed' }),
      ],
      []
    );
    expect(rows.map((r) => r.employeeName)).toEqual(['Ahmed', 'Zaid']);
  });
});

describe('rowFromPayslip', () => {
  it('carries the stored snapshot into the dialog row', () => {
    const row = rowFromPayslip(
      saved({
        status: 'paid',
        present_days: 19,
        absent_days: 2,
        overtime_hours: 3,
        paid_at: '2026-11-01T00:00:00Z',
      }),
      'Ahmed Saleh'
    );
    expect(row.status).toBe('paid');
    expect(row.presentDays).toBe(19);
    expect(row.absentDays).toBe(2);
    expect(row.overtimeHours).toBe(3);
    expect(row.net).toBe(7268.75);
    expect(row.paidAt).toBe('2026-11-01T00:00:00Z');
  });
});

describe('totals and counts', () => {
  it('adds each money column', () => {
    const rows = mergePayroll(
      [
        draft({ employeeId: 'a', net: 100, base: 50, allowances: 25 }),
        draft({ employeeId: 'b', net: 200, base: 100, allowances: 50 }),
      ],
      []
    );
    const totals = rowTotals(rows);
    expect(totals.base).toBe(150);
    expect(totals.allowances).toBe(75);
    expect(totals.net).toBe(300);
  });

  it('counts rows by status', () => {
    const rows = mergePayroll(
      [
        draft({ employeeId: 'a' }),
        draft({ employeeId: 'b' }),
        draft({ employeeId: 'c' }),
      ],
      [
        saved({ id: 's1', employee_id: 'a', status: 'approved' }),
        saved({ id: 's2', employee_id: 'b', status: 'paid' }),
      ]
    );
    expect(payrollCounts(rows)).toEqual({
      none: 1,
      draft: 0,
      approved: 1,
      paid: 1,
    });
  });
});
