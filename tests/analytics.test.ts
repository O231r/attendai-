import { describe, expect, it } from 'vitest';
import {
  approvedLeaveDays,
  buildAttendanceTrend,
  buildLateness,
  buildOvertime,
  daysBefore,
  monthEnd,
  monthStart,
  shiftIso,
  totalBreakMinutes,
} from '@/lib/analytics/attendance';
import { weekdayShort } from '@/lib/dates';
import type {
  AttendanceLog,
  BreakRow,
  Employee,
  LeaveRequest,
} from '@/lib/supabase/types';

const TODAY = '2026-03-18'; // a Wednesday

function employee(over: Partial<Employee> = {}): Employee {
  return {
    id: 'e1',
    company_id: 'c1',
    email: 'e1@test.sa',
    full_name: 'Emp One',
    full_name_ar: null,
    phone: null,
    role: 'employee',
    department: 'Ops',
    position: 'Coordinator',
    nationality: 'Saudi',
    national_id_iqama: null,
    hire_date: null,
    status: 'active',
    leave_balance: 21,
    base_salary: 8000,
    housing_allowance: 0,
    transport_allowance: 0,
    other_allowance: 0,
    manager_id: null,
    avatar_url: null,
    whatsapp_opt_out: false,
    created_at: TODAY,
    ...over,
  };
}

function log(over: Partial<AttendanceLog> = {}): AttendanceLog {
  return {
    id: 'a1',
    company_id: 'c1',
    employee_id: 'e1',
    branch_id: null,
    shift_id: null,
    work_date: TODAY,
    check_in_at: `${TODAY}T08:00:00Z`,
    check_out_at: `${TODAY}T17:00:00Z`,
    worked_minutes: 540,
    break_minutes: 60,
    late_minutes: 0,
    status: 'present',
    method: 'gps',
    ...over,
  } as AttendanceLog;
}

describe('date helpers', () => {
  it('shifts across a month boundary', () => {
    expect(shiftIso('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftIso('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('computes days before without drifting', () => {
    expect(daysBefore(TODAY, 29)).toBe('2026-02-17');
  });

  it('finds the month boundaries, including February', () => {
    expect(monthStart(TODAY)).toBe('2026-03-01');
    expect(monthEnd(TODAY)).toBe('2026-03-31');
    expect(monthEnd('2026-02-10')).toBe('2026-02-28');
    expect(monthEnd('2024-02-10')).toBe('2024-02-29'); // leap year
  });

  it('names the weekday without an off-by-one', () => {
    // 2026-03-18 is a Wednesday. Parsing at UTC noon keeps it
    // Wednesday for timezones either side of UTC.
    expect(weekdayShort(TODAY, 'en')).toBe('Wed');
    expect(weekdayShort('2026-03-15', 'en')).toBe('Sun');
  });
});

describe('attendance trend', () => {
  it('gives every day a unique date for use as a React key', () => {
    const points = buildAttendanceTrend(
      [],
      [employee()],
      14,
      TODAY,
      (iso) => iso
    );
    expect(points).toHaveLength(14);
    expect(new Set(points.map((p) => p.date)).size).toBe(14);
  });

  it('counts present from check-in rows only', () => {
    const logs = [
      log({ work_date: '2026-03-17', employee_id: 'a' }),
      log({ work_date: '2026-03-17', employee_id: 'b', check_in_at: null }),
    ];
    const points = buildAttendanceTrend(
      logs,
      [employee({ id: 'a' }), employee({ id: 'b' })],
      3,
      TODAY,
      (iso) => iso
    );
    const day = points.find((p) => p.date === '2026-03-17')!;
    expect(day.present).toBe(1);
    expect(day.absent).toBe(1);
  });

  it('never marks anyone absent on the weekend', () => {
    // Saudi weekend is Friday (5) and Saturday (6). Sunday (0) and
    // Monday (1) are ordinary working days. The 7-day window ending
    // 2026-03-18 covers 03-12 (Thu) through 03-18 (Wed).
    const points = buildAttendanceTrend(
      [],
      [employee()],
      7,
      TODAY,
      (iso) => iso
    );
    expect(points.map((p) => p.date)).toContain('2026-03-13'); // Fri
    expect(points.find((p) => p.date === '2026-03-13')!.absent).toBe(0);
    expect(points.find((p) => p.date === '2026-03-14')!.absent).toBe(0); // Sat
    // A working day with no rows IS absent.
    expect(points.find((p) => p.date === '2026-03-15')!.absent).toBe(1); // Sun
    expect(points.find((p) => p.date === '2026-03-16')!.absent).toBe(1); // Mon
  });

  it('honours a company that works Saturdays', () => {
    const points = buildAttendanceTrend(
      [],
      [employee()],
      7,
      TODAY,
      (iso) => iso,
      [5] // Friday off, Saturday is a working day
    );
    expect(points.find((p) => p.date === '2026-03-14')!.absent).toBe(1);
    expect(points.find((p) => p.date === '2026-03-13')!.absent).toBe(0);
  });

  it('ignores managers and non-active staff in the headcount', () => {
    const team = [
      employee({ id: 'a' }),
      employee({ id: 'b', role: 'manager' }),
      employee({ id: 'c', status: 'terminated' }),
    ];
    const points = buildAttendanceTrend([], team, 1, TODAY, (iso) => iso);
    expect(points[0].absent).toBe(1);
  });
});

describe('lateness', () => {
  it('sums late minutes per employee over the window', () => {
    const rows = buildLateness(
      [
        log({ employee_id: 'e1', late_minutes: 20 }),
        log({ employee_id: 'e1', late_minutes: 15 }),
        log({ employee_id: 'e2', late_minutes: 40 }),
        log({ employee_id: 'e3', late_minutes: 0 }),
      ],
      [employee({ id: 'e1' }), employee({ id: 'e2' }), employee({ id: 'e3' })],
      daysBefore(TODAY, 29)
    );
    expect(rows[0]).toEqual({ employeeId: 'e2', name: 'Emp One', value: 40 });
    expect(rows[1]).toMatchObject({ employeeId: 'e1', value: 35 });
    expect(rows).toHaveLength(2);
  });

  it('excludes anything before the window', () => {
    const rows = buildLateness(
      [log({ late_minutes: 30, work_date: '2026-01-01' })],
      [employee()],
      daysBefore(TODAY, 29)
    );
    expect(rows).toHaveLength(0);
  });
});

describe('overtime', () => {
  it('only counts time past the daily threshold, in hours', () => {
    const rows = buildOvertime(
      [
        log({ employee_id: 'e1', worked_minutes: 600 }), // +120
        log({ employee_id: 'e2', worked_minutes: 480 }), // +0
        log({ employee_id: 'e3', worked_minutes: 300 }), // under
      ],
      [employee({ id: 'e1' }), employee({ id: 'e2' }), employee({ id: 'e3' })],
      daysBefore(TODAY, 29)
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ employeeId: 'e1', value: 2 });
  });

  it('rounds to 2 decimals, not to integers', () => {
    const rows = buildOvertime(
      // +95 minutes = 1.5833... h
      [log({ employee_id: 'e1', worked_minutes: 575 })],
      [employee()],
      daysBefore(TODAY, 29)
    );
    expect(rows[0].value).toBe(1.58);
  });
});

describe('break minutes', () => {
  it('sums only closed breaks, and never goes negative', () => {
    const breaks = [
      {
        id: 'b1',
        employee_id: 'e1',
        work_date: TODAY,
        started_at: `${TODAY}T10:00:00Z`,
        ended_at: `${TODAY}T10:30:00Z`,
      },
      // An open break has no end; contributes 0 rather than NaN.
      {
        id: 'b2',
        employee_id: 'e1',
        work_date: TODAY,
        started_at: `${TODAY}T12:00:00Z`,
        ended_at: null,
      },
      // Nonsense order must not subtract.
      {
        id: 'b3',
        employee_id: 'e1',
        work_date: TODAY,
        started_at: `${TODAY}T14:00:00Z`,
        ended_at: `${TODAY}T13:00:00Z`,
      },
    ] as BreakRow[];

    expect(totalBreakMinutes(breaks, 'e1', daysBefore(TODAY, 29))).toBe(30);
  });
});

describe('approved leave days', () => {
  const leave = (over: Record<string, unknown>) =>
    ({
      id: 'l1',
      employee_id: 'e1',
      start_date: '2026-03-10',
      end_date: '2026-03-12',
      days: 3,
      type: 'annual',
      status: 'approved',
      ...over,
    }) as unknown as LeaveRequest;

  it('counts inclusive days that overlap the payroll month', () => {
    expect(
      approvedLeaveDays([leave({})], 'e1', monthStart(TODAY), monthEnd(TODAY))
    ).toBe(3);
  });

  it('ignores pending and rejected requests', () => {
    expect(
      approvedLeaveDays(
        [
          leave({ status: 'pending' }),
          leave({ status: 'rejected' }),
        ],
        'e1',
        monthStart(TODAY),
        monthEnd(TODAY)
      )
    ).toBe(0);
  });

  it('counts a single-day leave as one day, never zero', () => {
    expect(
      approvedLeaveDays(
        [leave({ start_date: '2026-03-10', end_date: null, days: 1 })],
        'e1',
        monthStart(TODAY),
        monthEnd(TODAY)
      )
    ).toBe(1);
  });

  it('ignores a month that does not overlap', () => {
    expect(
      approvedLeaveDays(
        [leave({ start_date: '2026-01-05', end_date: '2026-01-06' })],
        'e1',
        monthStart(TODAY),
        monthEnd(TODAY)
      )
    ).toBe(0);
  });
});