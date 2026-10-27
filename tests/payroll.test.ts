import { describe, expect, it } from 'vitest';
import {
  computePayroll,
  computePayslip,
  countDays,
  daysBetweenIso,
  daysInMonth,
  employmentRatio,
  isPayable,
  isSaudi,
  monthEndOf,
  overtimeHours,
  payrollTotals,
  periodMonthFromInput,
  periodMonthInput,
  round2,
  type PayrollSettings,
} from '@/lib/payroll/calculate';
import type {
  AttendanceLog,
  Employee,
  LeaveRequest,
} from '@/lib/supabase/types';

// October 2026: the 1st is a Thursday. Weekends are Fri/Sat.
const PERIOD = '2026-10-01';
const TODAY = '2026-11-02'; // period is over, so full-month absence counts

function settings(over: Partial<PayrollSettings> = {}): PayrollSettings {
  return {
    periodMonth: PERIOD,
    todayIso: TODAY,
    weekendDays: [5, 6],
    ...over,
  };
}

function employee(over: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-1',
    company_id: 'co-1',
    full_name: 'Ahmed Saleh',
    full_name_ar: null,
    email: 'ahmed@example.com',
    phone: null,
    role: 'employee',
    department: null,
    position: null,
    nationality: 'Saudi',
    national_id_iqama: null,
    hire_date: '2024-01-01',
    status: 'active',
    leave_balance: 21,
    base_salary: 6000,
    housing_allowance: 1500,
    transport_allowance: 500,
    other_allowance: 0,
    manager_id: null,
    avatar_url: null,
    whatsapp_opt_out: false,
    created_at: '2024-01-01T00:00:00Z',
    ...over,
  };
}

function log(over: Partial<AttendanceLog> = {}): AttendanceLog {
  return {
    id: `log-${over.work_date ?? 'x'}`,
    company_id: 'co-1',
    employee_id: 'emp-1',
    work_date: '2026-10-01',
    check_in_at: '2026-10-01T05:00:00Z',
    check_out_at: '2026-10-01T13:00:00Z',
    method: 'gps',
    lat: null,
    lng: null,
    accuracy_m: null,
    distance_m: null,
    status: 'present',
    late_minutes: 0,
    worked_minutes: 480,
    notes: null,
    ...over,
  };
}

function leave(over: Partial<LeaveRequest> = {}): LeaveRequest {
  return {
    id: 'leave-1',
    company_id: 'co-1',
    employee_id: 'emp-1',
    type: 'annual',
    start_date: '2026-10-05',
    end_date: '2026-10-05',
    days: 1,
    reason: null,
    attachment_url: null,
    status: 'approved',
    decided_by: null,
    decided_at: null,
    decision_note: null,
    created_at: '2026-10-01T00:00:00Z',
    ...over,
  };
}

describe('small helpers', () => {
  it('rounds to two decimals without float drift', () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(1.005)).toBe(1.01);
    expect(round2(2.675)).toBe(2.68);
  });

  it('knows the Saudi spellings and treats a missing value as Saudi', () => {
    expect(isSaudi('Saudi')).toBe(true);
    expect(isSaudi('saudi arabia')).toBe(true);
    expect(isSaudi('سعودي')).toBe(true);
    expect(isSaudi(null)).toBe(true);
    expect(isSaudi('Yemeni')).toBe(false);
    expect(isSaudi('مصري')).toBe(false);
  });

  it('knows how long each month is, including a leap February', () => {
    expect(daysInMonth('2026-10-01')).toBe(31);
    expect(daysInMonth('2026-02-01')).toBe(28);
    expect(daysInMonth('2024-02-01')).toBe(29);
    expect(daysInMonth('2026-04-01')).toBe(30);
  });

  it('finds the last day of the month', () => {
    expect(monthEndOf('2026-10-01')).toBe('2026-10-31');
    expect(monthEndOf('2026-02-01')).toBe('2026-02-28');
  });

  it('normalises a month input to the stored first day', () => {
    expect(periodMonthFromInput('2026-10')).toBe('2026-10-01');
    expect(periodMonthInput('2026-10-01')).toBe('2026-10');
  });

  it('counts whole days between ISO dates', () => {
    expect(daysBetweenIso('2026-10-01', '2026-10-31')).toBe(30);
    expect(daysBetweenIso('2026-10-31', '2026-10-01')).toBe(-30);
  });
});

describe('employment ratio (partial month)', () => {
  it('pays a full month when hired before it started', () => {
    expect(employmentRatio('2024-01-01', PERIOD)).toBe(1);
    expect(employmentRatio(null, PERIOD)).toBe(1);
  });

  it('pays from the hire date to month end', () => {
    // Hired on the 16th of a 31-day month: 16 of 31 days employed.
    expect(employmentRatio('2026-10-16', PERIOD)).toBe(0.52);
  });

  it('pays nothing when hired after the month', () => {
    expect(employmentRatio('2026-12-01', PERIOD)).toBe(0);
  });
});

describe('day classification', () => {
  it('counts workdays and ignores the company weekend', () => {
    // October 2026 has 31 days; Thu 1st. Fridays = 2,9,16,23,30
    // and Saturdays = 3,10,17,24,31 → 10 weekend days, 21 workdays.
    const counts = countDays(employee(), [], [], settings());
    expect(counts.scheduled).toBe(21);
    expect(counts.absent).toBe(21);
  });

  it('respects a company that works Saturdays', () => {
    const counts = countDays(
      employee(),
      [],
      [],
      settings({ weekendDays: [5] })
    );
    // Only Fridays are closed → 26 workdays.
    expect(counts.scheduled).toBe(26);
  });

  it('never counts a day beyond today as absent', () => {
    const counts = countDays(
      employee(),
      [],
      [],
      settings({ todayIso: '2026-10-07' })
    );
    // Thu 1, Sun 4, Mon 5, Tue 6, Wed 7 → 5 workdays so far.
    expect(counts.scheduled).toBe(5);
  });

  it('marks approved leave as leave, not absence', () => {
    const counts = countDays(employee(), [], [leave()], settings());
    expect(counts.paidLeave).toBe(1);
    expect(counts.absent).toBe(20);
  });

  it('separates unpaid leave from paid leave', () => {
    const counts = countDays(
      employee(),
      [],
      [leave({ type: 'unpaid' })],
      settings()
    );
    expect(counts.unpaidLeave).toBe(1);
    expect(counts.paidLeave).toBe(0);
  });

  it('ignores pending and rejected leave', () => {
    const counts = countDays(
      employee(),
      [],
      [
        leave({ status: 'pending' }),
        leave({ id: 'l2', status: 'rejected' }),
      ],
      settings()
    );
    expect(counts.paidLeave).toBe(0);
    expect(counts.absent).toBe(21);
  });

  it('never double-counts a day as both leave and absence', () => {
    const counts = countDays(
      employee(),
      [log({ work_date: '2026-10-05', check_in_at: null, worked_minutes: 0 })],
      [leave({ start_date: '2026-10-05', end_date: '2026-10-05' })],
      settings()
    );
    expect(counts.paidLeave).toBe(1);
    // The log for that day must not also be counted present or absent.
    expect(counts.present).toBe(0);
    expect(counts.absent).toBe(20);
  });

  it('counts a present day once', () => {
    const counts = countDays(
      employee(),
      [log({ work_date: '2026-10-01' })],
      [],
      settings()
    );
    expect(counts.present).toBe(1);
    expect(counts.absent).toBe(20);
  });

  it('does not count days before the hire date', () => {
    const counts = countDays(
      employee({ hire_date: '2026-10-16' }),
      [],
      [],
      settings()
    );
    // 16–31 Oct: Thu 16? The 16th is a Friday. Workdays from the
    // 16th onward: 18,19,20,21,22,25,26,27,28,29 → 10.
    expect(counts.scheduled).toBe(10);
  });

  it('treats a holiday as neither work nor absence', () => {
    const counts = countDays(
      employee(),
      [log({ work_date: '2026-10-01', status: 'holiday', check_in_at: null })],
      [],
      settings()
    );
    expect(counts.scheduled).toBe(20);
  });

  it('treats an unapproved "leave" log as leave, not absence', () => {
    const counts = countDays(
      employee(),
      [
        log({
          work_date: '2026-10-01',
          status: 'leave',
          check_in_at: null,
          worked_minutes: 0,
        }),
      ],
      [],
      settings()
    );
    expect(counts.paidLeave).toBe(1);
    expect(counts.absent).toBe(20);
  });
});

describe('overtime', () => {
  it('sums minutes beyond the contractual day', () => {
    const logs = [
      log({ work_date: '2026-10-01', worked_minutes: 600 }), // +120
      log({ work_date: '2026-10-04', worked_minutes: 480 }), // +0
      log({ work_date: '2026-10-05', worked_minutes: 540 }), // +60
    ];
    expect(overtimeHours(logs, 'emp-1', PERIOD, 8)).toBe(3);
  });

  it('ignores overtime on a day with no check-in', () => {
    const logs = [
      log({
        work_date: '2026-10-01',
        check_in_at: null,
        worked_minutes: 900,
      }),
    ];
    expect(overtimeHours(logs, 'emp-1', PERIOD, 8)).toBe(0);
  });

  it('ignores other employees and other months', () => {
    const logs = [
      log({ employee_id: 'emp-2', worked_minutes: 600 }),
      log({ work_date: '2026-09-30', worked_minutes: 600 }),
    ];
    expect(overtimeHours(logs, 'emp-1', PERIOD, 8)).toBe(0);
  });
});

describe('payslip arithmetic (FR-9.1)', () => {
  it('computes base + allowances − GOSI when the month is fully absent', () => {
    const draft = computePayslip(employee(), [], [], settings());
    // 6000 base + 2000 allowances; each of 21 workdays docked at
    // 8000/30 = 266.6667 → 5600.00 deductions.
    expect(draft.base).toBe(6000);
    expect(draft.allowances).toBe(2000);
    expect(draft.deductions).toBe(5600);
    // GOSI on base + housing = 7500 × 9.75% = 731.25.
    expect(draft.gosiEmployee).toBe(731.25);
    expect(draft.net).toBe(round2(8000 - 5600 - 731.25));
  });

  it('pays a full month with nothing deducted and GOSI taken', () => {
    const logs = octoberWorkdays().map((d) =>
      log({ work_date: d, worked_minutes: 480 })
    );
    const draft = computePayslip(employee(), logs, [], settings());
    expect(draft.base).toBe(6000);
    expect(draft.allowances).toBe(2000);
    expect(draft.overtime).toBe(0);
    expect(draft.deductions).toBe(0);
    expect(draft.gosiEmployee).toBe(731.25);
    expect(draft.net).toBe(7268.75);
    expect(draft.warnings).toEqual([]);
  });

  it('pays overtime at 1.5× the hourly wage', () => {
    const logs = octoberWorkdays().map((d) =>
      log({ work_date: d, worked_minutes: 540 }) // +60 min = 1h each
    );
    const draft = computePayslip(employee(), logs, [], settings());
    // Hourly = 8000 / 240 = 33.3333; × 1.5 × 21 hours.
    expect(draft.overtimeHours).toBe(21);
    expect(draft.overtime).toBe(1050);
  });

  it('deducts unpaid leave but not paid leave', () => {
    const logs = octoberWorkdays().map((d) =>
      log({ work_date: d, worked_minutes: 480 })
    );
    // Remove two workdays from the logs and book them as leave.
    const unpaid = leave({
      type: 'unpaid',
      start_date: '2026-10-01',
      end_date: '2026-10-04',
    });
    const paid = leave({
      id: 'l2',
      type: 'annual',
      start_date: '2026-10-05',
      end_date: '2026-10-06',
    });
    const draft = computePayslip(
      employee(),
      logs.filter(
        (l) => !['2026-10-01', '2026-10-04', '2026-10-05', '2026-10-06'].includes(l.work_date)
      ),
      [unpaid, paid],
      settings()
    );
    expect(draft.unpaidLeaveDays).toBe(2);
    expect(draft.paidLeaveDays).toBe(2);
    expect(draft.absentDays).toBe(0);
    // Daily 266.6667 × 2 unpaid days.
    expect(draft.deductions).toBe(533.33);
  });

  it('charges no employee GOSI to a non-Saudi', () => {
    const draft = computePayslip(
      employee({ nationality: 'Egyptian' }),
      [],
      [],
      settings()
    );
    expect(draft.gosiEmployee).toBe(0);
  });

  it('caps the GOSI contributory wage at 45,000', () => {
    const draft = computePayslip(
      employee({
        base_salary: 60_000,
        housing_allowance: 10_000,
        transport_allowance: 0,
        other_allowance: 0,
      }),
      [],
      [],
      settings()
    );
    expect(draft.gosiEmployee).toBe(4387.5); // 45,000 × 9.75%
  });

  it('prorates base and allowances for a mid-month hire', () => {
    const draft = computePayslip(
      employee({ hire_date: '2026-10-16' }),
      [],
      [],
      settings({ todayIso: '2026-11-02' })
    );
    // 16 of 31 days = 0.52 ratio.
    expect(draft.base).toBe(3120);
    expect(draft.allowances).toBe(1040);
    expect(draft.net).toBeLessThan(3120 + 1040);
  });

  it('does not count absence before the hire date', () => {
    const young = employee({ hire_date: '2026-10-30' });
    const counts = countDays(young, [], [], settings());
    // Fri 30 and Sat 31 — both weekend, so no scheduled days at all.
    expect(counts.scheduled).toBe(0);
  });

  it('warns when the employee has no salary on file', () => {
    const draft = computePayslip(
      employee({ base_salary: null }),
      [],
      [],
      settings()
    );
    expect(draft.warnings).toContain('missing_salary');
    expect(draft.base).toBe(0);
  });

  it('warns when nationality is missing rather than guessing silently', () => {
    const draft = computePayslip(
      employee({ nationality: null }),
      [],
      [],
      settings()
    );
    expect(draft.warnings).toContain('missing_nationality');
    // ...and still withholds the share, matching the column default.
    expect(draft.gosiEmployee).toBe(731.25);
  });

  it('warns when the period has not started yet', () => {
    const draft = computePayslip(
      employee(),
      [],
      [],
      settings({ todayIso: '2026-09-15' })
    );
    expect(draft.warnings).toContain('future_period');
    expect(draft.deductions).toBe(0);
  });
});

describe('payable employees', () => {
  it('excludes inactive and terminated staff', () => {
    expect(isPayable(employee({ status: 'inactive' }), PERIOD)).toBe(false);
    expect(isPayable(employee({ status: 'terminated' }), PERIOD)).toBe(false);
  });

  it('excludes someone hired after the period', () => {
    expect(isPayable(employee({ hire_date: '2026-12-01' }), PERIOD)).toBe(false);
  });

  it('includes an active employee hired inside the period', () => {
    expect(isPayable(employee({ hire_date: '2026-10-16' }), PERIOD)).toBe(true);
  });
});

describe('whole-company run', () => {
  it('computes only payable employees, sorted by name', () => {
    const employees = [
      employee({ id: 'b', full_name: 'Zaid' }),
      employee({ id: 'a', full_name: 'Ahmed' }),
      employee({ id: 'c', full_name: 'Gone', status: 'terminated' }),
    ];
    const drafts = computePayroll(employees, [], [], settings());
    expect(drafts.map((d) => d.employeeName)).toEqual(['Ahmed', 'Zaid']);
  });

  it('totals the run', () => {
    const employees = [
      employee({ id: 'a', full_name: 'Ahmed' }),
      employee({ id: 'b', full_name: 'Bilal' }),
    ];
    const drafts = computePayroll(employees, [], [], settings());
    const totals = payrollTotals(drafts);
    expect(totals.base).toBe(12_000);
    expect(totals.allowances).toBe(4000);
    expect(totals.gosiEmployee).toBe(1462.5);
    expect(totals.net).toBe(round2(drafts[0].net + drafts[1].net));
  });
});

/**
 * Every scheduled workday in October 2026 (Thu 1st, Fri/Sat weekend).
 * Generated rather than typed so the test cannot drift from the
 * calendar it is asserting about.
 */
function octoberWorkdays(): string[] {
  const days: string[] = [];
  for (let d = 1; d <= 31; d++) {
    const iso = `2026-10-${String(d).padStart(2, '0')}`;
    const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
    if (dow !== 5 && dow !== 6) days.push(iso);
  }
  return days;
}
