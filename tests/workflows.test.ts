import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  assignmentOnDate,
  approvedLeaveOnDate,
  formatWeekRange,
  isWeekend,
  minutesToTime,
  plannerRows,
  shiftConflicts,
  shiftCrossesMidnight,
  shiftDurationMinutes,
  shiftTimeLabel,
  startOfWeekIso,
  timeToMinutes,
  weekDates,
} from '@/lib/shifts/rules';
import {
  annualLeaveEntitlement,
  endOfServiceAward,
  isRamadan,
  noticePeriodDays,
  overtimePay,
  sickLeavePay,
  workingHoursForDate,
} from '@/lib/labor-law';
import {
  inclusiveDays,
  overlappingLeave,
  reservedAnnualDays,
  rangesOverlap,
  sickLeavePreview,
  usedLeaveDays,
  validateLeaveRequest,
} from '@/lib/leave/rules';
import {
  contractRenewalKey,
  isoDaysAhead,
  planContractRenewals,
  unnotifiedRenewals,
} from '@/lib/contracts/renewals';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  NOTIFICATION_KINDS,
  notificationEnabled,
  notificationSettingKey,
  readNotificationSettings,
  writeNotificationSettings,
} from '@/lib/notifications/settings';
import { createRateLimiter } from '@/lib/ai/rate-limit';
import { localHumainAnswer } from '@/lib/ai/local';
import { buildDemoSeed } from '@/lib/demo/seed';
import type {
  Company,
  Contract,
  Employee,
  LeaveRequest,
  Shift,
  ShiftAssignment,
} from '@/lib/supabase/types';

const TODAY = '2026-10-26';

function employee(over: Partial<Employee> = {}): Employee {
  return {
    id: 'e1',
    company_id: 'c1',
    email: 'e1@test.sa',
    full_name: 'Employee One',
    full_name_ar: null,
    phone: '+966500000000',
    role: 'employee',
    department: 'Ops',
    position: 'Coordinator',
    nationality: 'Saudi',
    national_id_iqama: null,
    hire_date: '2020-01-01',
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

function shift(over: Partial<Shift> = {}): Shift {
  return {
    id: 's1',
    company_id: 'c1',
    name: 'Morning',
    start_time: '08:00',
    end_time: '17:00',
    grace_minutes: 15,
    crosses_midnight: false,
    ...over,
  };
}

function leave(over: Partial<LeaveRequest> = {}): LeaveRequest {
  return {
    id: 'l1',
    company_id: 'c1',
    employee_id: 'e1',
    type: 'annual',
    start_date: '2026-10-01',
    end_date: '2026-10-02',
    days: 2,
    reason: null,
    attachment_url: null,
    status: 'pending',
    decided_by: null,
    decided_at: null,
    decision_note: null,
    created_at: `${TODAY}T08:00:00Z`,
    ...over,
  };
}

function assignment(over: Partial<ShiftAssignment> = {}): ShiftAssignment {
  return {
    id: 'a1',
    company_id: 'c1',
    employee_id: 'e1',
    shift_id: 's1',
    branch_id: null,
    work_date: TODAY,
    ...over,
  };
}

function contract(over: Partial<Contract> = {}): Contract {
  return {
    id: 'ct1',
    company_id: 'c1',
    employee_id: 'e1',
    type: 'fixed',
    start_date: '2025-01-01',
    end_date: '2026-11-25',
    probation_days: null,
    document_url: null,
    status: 'active',
    renewal_notified_at: null,
    ...over,
  };
}

function company(settings: Company['settings']): Company {
  return {
    id: 'c1',
    name: 'Sample',
    name_ar: null,
    logo_url: null,
    cr_number: null,
    timezone: 'Asia/Riyadh',
    weekend_days: [5, 6],
    settings,
    created_at: TODAY,
  };
}

describe('Saudi labor-law defaults', () => {
  it('uses 21 days, rising to 30 after five years', () => {
    expect(annualLeaveEntitlement('2022-01-01', TODAY)).toBe(21);
    expect(annualLeaveEntitlement('2019-01-01', TODAY)).toBe(30);
    expect(annualLeaveEntitlement(null, TODAY)).toBe(21);
  });

  it('recognises Ramadan and the shorter working day', () => {
    expect(isRamadan('2026-02-20')).toBe(true);
    expect(isRamadan('2026-06-01')).toBe(false);
    const ramadan = workingHoursForDate('2026-02-20');
    expect(ramadan).toEqual({
      hoursPerDay: 6,
      hoursPerWeek: 36,
      ramadan: true,
    });
  });

  it('pays overtime at 150% of the hourly wage', () => {
    // 50 SAR/hour x 2 hours x 1.5
    expect(overtimePay(50, 2)).toBe(150);
    expect(overtimePay(0, 2)).toBe(0);
  });

  it('splits sick leave into 30 full, 60 at 75%, 30 unpaid', () => {
    const pay = sickLeavePay(120, 0, 100);
    expect(pay.segments.map((segment) => segment.days)).toEqual([30, 60, 30]);
    expect(pay.weightedPayDays).toBe(75);
    expect(pay.amount).toBe(7500);
    expect(pay.excessDays).toBe(0);
  });

  it('continues the sick-leave tiers after days already used', () => {
    const pay = sickLeavePay(40, 20, 100);
    expect(pay.segments[0].days).toBe(10);
    expect(pay.segments[1].days).toBe(30);
    expect(pay.amount).toBe(3250);
  });

  it('calculates the end-of-service award and resignation tiers', () => {
    const employer = endOfServiceAward({ monthlyWage: 10000, years: 7 });
    // 5 x 0.5 month + 2 x 1 month = 4.5 months
    expect(employer.payable).toBe(45000);

    const resigned = endOfServiceAward({
      monthlyWage: 10000,
      years: 7,
      initiatedBy: 'employee',
    });
    expect(resigned.payable).toBe(30000);
    expect(resigned.reduction).toBe(15000);
  });

  it('uses 60/30 day notice periods', () => {
    expect(noticePeriodDays('employer')).toBe(60);
    expect(noticePeriodDays('employee')).toBe(30);
  });
});

describe('shift planner helpers', () => {
  it('starts the week on Sunday', () => {
    expect(startOfWeekIso(TODAY)).toBe('2026-10-25');
    expect(weekDates('2026-10-25')).toHaveLength(7);
    expect(addDaysIso('2026-10-25', 7)).toBe('2026-11-01');
    expect(isWeekend('2026-10-30', [5, 6])).toBe(true);
    expect(isWeekend('2026-10-29', [5, 6])).toBe(false);
  });

  it('normalises times and handles overnight shifts', () => {
    expect(timeToMinutes('08:30')).toBe(510);
    expect(minutesToTime(510)).toBe('08:30');
    expect(minutesToTime(-30)).toBe('23:30');
    expect(shiftCrossesMidnight('22:00', '06:00')).toBe(true);
    expect(shiftDurationMinutes(shift())).toBe(540);
    expect(
      shiftDurationMinutes(
        shift({ start_time: '22:00', end_time: '06:00', crosses_midnight: true })
      )
    ).toBe(480);
    expect(
      shiftTimeLabel(
        shift({ start_time: '22:00', end_time: '06:00', crosses_midnight: true })
      )
    ).toContain('+1');
  });

  it('finds assignments and approved leave on a date', () => {
    const row = assignment();
    expect(assignmentOnDate('e1', TODAY, [row])?.id).toBe('a1');
    expect(assignmentOnDate('e2', TODAY, [row])).toBeNull();
    expect(
      approvedLeaveOnDate('e1', TODAY, [
        leave({ start_date: TODAY, end_date: TODAY, status: 'approved' }),
      ])?.id
    ).toBe('l1');
    expect(
      approvedLeaveOnDate('e1', TODAY, [
        leave({ start_date: TODAY, end_date: TODAY, status: 'pending' }),
      ])
    ).toBeNull();
  });

  it('reports inactive, missing, leave and double-assignment conflicts', () => {
    expect(
      shiftConflicts({
        employee: employee(),
        shift: shift(),
        workDate: TODAY,
        leaves: [],
        assignments: [],
      })
    ).toEqual([]);

    const conflicts = shiftConflicts({
      employee: employee({ status: 'inactive' }),
      shift: null,
      workDate: TODAY,
      leaves: [
        leave({ start_date: TODAY, end_date: TODAY, status: 'approved' }),
      ],
      assignments: [assignment()],
    });
    expect(conflicts).toEqual([
      'employee_inactive',
      'shift_missing',
      'leave_overlap',
      'double_assignment',
    ]);

    expect(
      shiftConflicts({
        employee: employee(),
        shift: shift(),
        workDate: TODAY,
        leaves: [],
        assignments: [assignment()],
        currentAssignmentId: 'a1',
      })
    ).toEqual([]);
  });

  it('builds planner rows for active employees only', () => {
    const dates = weekDates('2026-10-25');
    const rows = plannerRows(
      [
        employee({ id: 'b', full_name: 'B' }),
        employee({ id: 'a', full_name: 'A' }),
        employee({ id: 'c', full_name: 'C', status: 'terminated' }),
      ],
      dates,
      [assignment({ employee_id: 'a', work_date: '2026-10-26' })]
    );
    expect(rows.map((row) => row.employee.id)).toEqual(['a', 'b']);
    expect(rows[0].assignments['2026-10-26']?.id).toBe('a1');
    expect(rows[0].assignments['2026-10-27']).toBeNull();
  });

  it('formats a week range', () => {
    expect(formatWeekRange('2026-10-25', 'en')).toContain('2026');
  });
});

describe('leave validation', () => {
  it('counts inclusive days and detects overlapping ranges', () => {
    expect(inclusiveDays('2026-10-01', '2026-10-03')).toBe(3);
    expect(inclusiveDays('2026-10-03', '2026-10-01')).toBe(-1);
    expect(rangesOverlap('2026-10-01', '2026-10-03', '2026-10-03', '2026-10-05')).toBe(true);
    expect(rangesOverlap('2026-10-01', '2026-10-02', '2026-10-03', '2026-10-05')).toBe(false);
  });

  it('rejects invalid dates and mismatched day counts', () => {
    const result = validateLeaveRequest({
      employeeId: 'e1',
      type: 'annual',
      startDate: '2026-10-05',
      endDate: '2026-10-01',
      days: 2,
      balance: 21,
      leaves: [],
    });
    expect(result.ok).toBe(false);
    expect(result.problems).toContain('invalid_dates');
    expect(result.problems).toContain('invalid_days');
  });

  it('rejects an overlap with pending or approved leave', () => {
    const result = validateLeaveRequest({
      employeeId: 'e1',
      type: 'annual',
      startDate: '2026-10-02',
      endDate: '2026-10-04',
      days: 3,
      balance: 21,
      leaves: [leave({ start_date: '2026-10-01', end_date: '2026-10-03' })],
    });
    expect(result.problems).toContain('leave_overlap');
  });

  it('reserves pending annual days against the balance for the same year', () => {
    const leaves = [
      leave({ id: 'p1', days: 5, status: 'pending' }),
      leave({ id: 'p2', days: 7, status: 'pending', start_date: '2025-10-01', end_date: '2025-10-07' }),
      leave({ id: 'p3', days: 4, status: 'approved' }),
    ];
    expect(reservedAnnualDays(leaves, 'e1', 2026)).toBe(5);
    expect(usedLeaveDays(leaves, 'e1', 'annual', 2026)).toBe(9);
    expect(
      overlappingLeave({
        employeeId: 'e1',
        startDate: '2026-10-02',
        endDate: '2026-10-02',
        leaves,
      })?.id
    ).toBe('p1');
  });

  it('rejects annual leave beyond the balance, counting pending days', () => {
    const result = validateLeaveRequest({
      employeeId: 'e1',
      type: 'annual',
      startDate: '2026-10-20',
      endDate: '2026-10-25',
      days: 6,
      balance: 10,
      leaves: [leave({ id: 'p1', days: 5, start_date: '2026-11-01', end_date: '2026-11-05' })],
    });
    expect(result.problems).toContain('insufficient_balance');
  });

  it('caps sick leave at the 120-day entitlement', () => {
    const result = validateLeaveRequest({
      employeeId: 'e1',
      type: 'sick',
      startDate: '2026-10-20',
      endDate: '2026-10-21',
      days: 2,
      balance: null,
      leaves: [leave({ id: 's1', type: 'sick', days: 119, start_date: '2026-01-01', end_date: '2026-04-29' })],
    });
    expect(result.problems).toContain('sick_entitlement_exceeded');
    expect(sickLeavePreview(2, [], 'e1', 2026, 100).amount).toBe(200);
  });
});

describe('contract renewal alerts', () => {
  it('picks the nearest crossed threshold', () => {
    expect(planContractRenewals([contract({ end_date: '2026-11-25' })], TODAY)[0].threshold).toBe(30);
    expect(planContractRenewals([contract({ end_date: '2026-11-02' })], TODAY)[0].threshold).toBe(7);
    expect(planContractRenewals([contract({ end_date: '2026-12-31' })], TODAY)[0].threshold).toBe(90);
    expect(planContractRenewals([contract({ end_date: '2027-06-01' })], TODAY)).toEqual([]);
    expect(planContractRenewals([contract({ status: 'terminated' })], TODAY)).toEqual([]);
  });

  it('builds stable dedupe keys and filters already-notified plans', () => {
    const plans = planContractRenewals([contract()], TODAY);
    expect(plans[0].dedupeKey).toBe(contractRenewalKey('ct1', 30));
    expect(unnotifiedRenewals(plans, [])).toHaveLength(1);
    expect(unnotifiedRenewals(plans, [plans[0].dedupeKey])).toEqual([]);
    expect(isoDaysAhead(TODAY, 90)).toBe('2027-01-24');
  });
});

describe('notification settings', () => {
  it('returns safe defaults for missing or malformed settings', () => {
    expect(readNotificationSettings(null)).toEqual(DEFAULT_NOTIFICATION_SETTINGS);
    expect(readNotificationSettings(company({}))).toEqual(DEFAULT_NOTIFICATION_SETTINGS);
    expect(
      readNotificationSettings(
        company({ notifications: { whatsapp: true, leave: false } })
      )
    ).toMatchObject({ whatsapp: true, leave: false, contracts: true });
  });

  it('preserves unrelated settings when writing preferences', () => {
    const next = writeNotificationSettings(company({ theme: 'dark' }), {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      whatsapp: true,
    });
    expect(next).toMatchObject({ theme: 'dark', notifications: { whatsapp: true } });
  });

  it('maps every kind to a preference and allows system always', () => {
    expect(NOTIFICATION_KINDS).toContain('shift_reminder');
    expect(notificationSettingKey('shift_reminder')).toBe('shifts');
    expect(notificationSettingKey('system')).toBe('whatsapp');
    expect(notificationEnabled(company({ notifications: { shifts: false } }), 'shift_reminder')).toBe(false);
    expect(notificationEnabled(company({ notifications: { shifts: false } }), 'system')).toBe(true);
  });
});

describe('Humain Local Mode and rate limiting', () => {
  it('answers leave, payroll, contracts, law and shift questions from browser data', () => {
    const state = buildDemoSeed('manager');
    expect(localHumainAnswer('Who is on leave?', state, 'en')).toContain('Annual leave balance');
    expect(localHumainAnswer('What is our payroll total?', state, 'en')).toContain('Payslip rows');
    expect(localHumainAnswer('Any contract renewals?', state, 'en')).toContain('Contracts ending');
    expect(localHumainAnswer('Saudi overtime rules', state, 'en')).toContain('Overtime: 150%');
    expect(localHumainAnswer('Attendance today', state, 'en')).toContain('Today:');
    expect(localHumainAnswer('', state, 'en')).toContain('Ask me');
  });

  it('enforces a fixed-window limit and resets', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect(limiter.check('u1', 0)).toMatchObject({ allowed: true, remaining: 1 });
    expect(limiter.check('u1', 100)).toMatchObject({ allowed: true, remaining: 0 });
    expect(limiter.check('u1', 200)).toMatchObject({ allowed: false, retryAfterMs: 800 });
    expect(limiter.check('u2', 200).allowed).toBe(true);
    expect(limiter.check('u1', 1001).allowed).toBe(true);
    limiter.reset('u1');
    expect(limiter.check('u1', 1002).allowed).toBe(true);
  });
});
