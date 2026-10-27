import { describe, expect, it } from 'vitest';
import {
  buildReport,
  contractReport,
  dailyReport,
  latenessReport,
  leaveReport,
  monthlyReport,
  overtimeReport,
  payrollReport,
} from '@/lib/reports/build';
import type { PayrollRow } from '@/lib/payroll/rows';
import type {
  AttendanceLog,
  Contract,
  Employee,
  LeaveRequest,
} from '@/lib/supabase/types';

const FROM = '2026-10-01';
const TO = '2026-10-31';
const TODAY = '2026-11-02';

function employee(over: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-1',
    company_id: 'co-1',
    full_name: 'Ahmed Saleh',
    full_name_ar: null,
    email: null,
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
    id: 'log-1',
    company_id: 'co-1',
    employee_id: 'emp-1',
    work_date: '2026-10-01',
    check_in_at: '2026-10-01T05:10:00Z',
    check_out_at: '2026-10-01T13:10:00Z',
    method: 'gps',
    lat: null,
    lng: null,
    accuracy_m: null,
    distance_m: null,
    status: 'present',
    late_minutes: 10,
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
    end_date: '2026-10-06',
    days: 2,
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

function contract(over: Partial<Contract> = {}): Contract {
  return {
    id: 'contract-1',
    company_id: 'co-1',
    employee_id: 'emp-1',
    type: 'fixed',
    start_date: '2026-01-01',
    end_date: '2026-12-31',
    probation_days: 90,
    document_url: null,
    status: 'active',
    renewal_notified_at: null,
    ...over,
  };
}

function payrollRow(over: Partial<PayrollRow> = {}): PayrollRow {
  return {
    employeeId: 'emp-1',
    employeeName: 'Ahmed Saleh',
    periodMonth: FROM,
    base: 6000,
    allowances: 2000,
    overtime: 100,
    deductions: 50,
    gosiEmployee: 731.25,
    net: 7318.75,
    overtimeHours: 2,
    absentDays: 0,
    unpaidLeaveDays: 0,
    paidLeaveDays: 0,
    presentDays: 21,
    warnings: [],
    status: 'draft',
    payslipId: 'slip-1',
    paidAt: null,
    stale: false,
    ...over,
  };
}

const window = {
  from: FROM,
  to: TO,
  todayIso: TODAY,
  weekendDays: [5, 6],
};

describe('daily attendance report', () => {
  it('marks a missing log as absent rather than hiding the employee', () => {
    const table = dailyReport([], [employee()], '2026-10-01');
    expect(table.rows).toEqual([
      ['Ahmed Saleh', 'absent', '', '', 0, 0],
    ]);
  });

  it('reports the log for the requested date', () => {
    const table = dailyReport(
      [log(), log({ id: 'log-2', work_date: '2026-10-02' })],
      [employee()],
      '2026-10-01'
    );
    expect(table.rows[0][1]).toBe('present');
    expect(table.rows[0][2]).toBe('2026-10-01T05:10:00Z');
    expect(table.rows[0][5]).toBe(480);
  });

  it('hides inactive employees', () => {
    const table = dailyReport([], [employee({ status: 'inactive' })], '2026-10-01');
    expect(table.rows).toHaveLength(0);
  });
});

describe('monthly attendance report', () => {
  it('counts present, absent and leave separately', () => {
    // One worked day; two days of approved annual leave; the rest
    // of the 21 October workdays are absent.
    const table = monthlyReport(
      [log({ work_date: '2026-10-01' })],
      [leave()],
      [employee()],
      window
    );
    const [, present, lateDays, absent, leaveDays] = table.rows[0];
    expect(present).toBe(1);
    expect(lateDays).toBe(1);
    expect(absent).toBe(18);
    expect(leaveDays).toBe(2);
  });

  it('reports worked and overtime hours', () => {
    const table = monthlyReport(
      [log({ work_date: '2026-10-01', worked_minutes: 540 })],
      [],
      [employee()],
      window
    );
    // 540 minutes = 9h worked, 1h beyond the 8h day.
    expect(table.rows[0][5]).toBe(9);
    expect(table.rows[0][6]).toBe(1);
  });

  it('does not count a day beyond today as absent', () => {
    const table = monthlyReport([], [], [employee()], {
      ...window,
      todayIso: '2026-10-07',
    });
    // Thu 1, Sun 4, Mon 5, Tue 6, Wed 7.
    expect(table.rows[0][3]).toBe(5);
  });
});

describe('lateness report', () => {
  it('sums only late days and sorts worst first', () => {
    const table = latenessReport(
      [
        log({ work_date: '2026-10-01', late_minutes: 10 }),
        log({ work_date: '2026-10-04', late_minutes: 30 }),
        log({ work_date: '2026-10-05', late_minutes: 0 }),
        log({
          id: 'other',
          employee_id: 'emp-2',
          work_date: '2026-10-01',
          late_minutes: 5,
        }),
      ],
      [employee(), employee({ id: 'emp-2', full_name: 'Bilal' })],
      FROM,
      TO
    );

    expect(table.rows).toEqual([
      ['Ahmed Saleh', 2, 40, 20, 30],
      ['Bilal', 1, 5, 5, 5],
    ]);
  });

  it('omits employees who were never late', () => {
    const table = latenessReport(
      [log({ late_minutes: 0 })],
      [employee()],
      FROM,
      TO
    );
    expect(table.rows).toHaveLength(0);
  });
});

describe('leave report', () => {
  it('includes requests overlapping the range, sorted by start date', () => {
    const table = leaveReport(
      [
        leave({ id: 'l1', start_date: '2026-10-20', end_date: '2026-10-21' }),
        leave({
          id: 'l2',
          start_date: '2026-09-28',
          end_date: '2026-10-02',
          status: 'pending',
        }),
        leave({ id: 'l3', start_date: '2026-12-01', end_date: '2026-12-02' }),
      ],
      [employee()],
      FROM,
      TO
    );

    expect(table.rows.map((r) => r[1])).toEqual(['annual', 'annual']);
    expect(table.rows[0][2]).toBe('2026-09-28');
    expect(table.rows[0][5]).toBe('pending');
    expect(table.rows[1][5]).toBe('approved');
    expect(table.rows).toHaveLength(2);
  });
});

describe('overtime report', () => {
  it('reports only employees with overtime, largest first', () => {
    const table = overtimeReport(
      [
        log({ work_date: '2026-10-01', worked_minutes: 600 }),
        log({ work_date: '2026-10-04', worked_minutes: 480 }),
      ],
      [employee(), employee({ id: 'emp-2', full_name: 'Bilal' })],
      FROM,
      TO
    );
    expect(table.rows).toEqual([['Ahmed Saleh', 2]]);
  });

  it('ignores a worked-minutes value on a day with no check-in', () => {
    const table = overtimeReport(
      [log({ check_in_at: null, worked_minutes: 900 })],
      [employee()],
      FROM,
      TO
    );
    expect(table.rows).toHaveLength(0);
  });
});

describe('contract expiry report', () => {
  it('reports days left and the derived status', () => {
    const table = contractReport(
      [
        contract({ end_date: '2026-11-12' }), // 10 days left
        contract({ id: 'c2', end_date: null, type: 'indefinite' }),
      ],
      [employee()],
      '2026-11-02'
    );
    expect(table.rows[0]).toEqual([
      'Ahmed Saleh',
      'fixed',
      '2026-01-01',
      '2026-11-12',
      10,
      'expiring',
    ]);
    // Indefinite: no end date, no days left, still active.
    expect(table.rows[1][3]).toBe('');
    expect(table.rows[1][4]).toBe('');
    expect(table.rows[1][5]).toBe('active');
  });

  it('keeps a terminated contract terminated even with a future end date', () => {
    const table = contractReport(
      [contract({ status: 'terminated' })],
      [employee()],
      '2026-11-02'
    );
    expect(table.rows[0][5]).toBe('terminated');
  });
});

describe('payroll summary report', () => {
  it('uses money formats and the payroll status', () => {
    const table = payrollReport([payrollRow()]);
    expect(table.columns.map((c) => c.format)).toEqual([
      'text',
      'money',
      'money',
      'money',
      'money',
      'money',
      'money',
      'payrollStatus',
    ]);
    expect(table.rows[0]).toEqual([
      'Ahmed Saleh',
      6000,
      2000,
      100,
      50,
      731.25,
      7318.75,
      'draft',
    ]);
  });
});

describe('buildReport dispatch', () => {
  const data = {
    employees: [employee()],
    logs: [log()],
    leaves: [leave()],
    contracts: [contract()],
    payroll: [payrollRow()],
    from: FROM,
    to: TO,
    todayIso: TODAY,
    weekendDays: [5, 6],
  };

  it('builds each kind', () => {
    for (const kind of [
      'daily',
      'monthly',
      'lateness',
      'leave',
      'overtime',
      'contracts',
      'payroll',
    ] as const) {
      const table = buildReport(kind, data);
      expect(table.columns.length).toBeGreaterThan(0);
    }
  });
});
