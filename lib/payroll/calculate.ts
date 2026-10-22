/**
 * Monthly payroll engine (FR-9.1).
 *
 * Pure functions over an employee's own rows, so the arithmetic can
 * be unit-tested without a database, a browser, or a clock. The UI
 * only renders what comes out of here.
 *
 * The formula is the one in the spec:
 *
 *   net = base + allowances + overtime
 *         − absence/unpaid deductions − GOSI employee share
 *
 * Saudi-specific rules are deliberately explicit constants rather
 * than literals buried in the loop, because a government inspector
 * will ask where each number came from:
 *
 * - overtime is paid at 1.5× the hourly wage (Labor Law art. 107)
 * - the employee's GOSI share is 9.75% (9% pension + 0.75% SANED)
 *   on basic + housing, capped at a contributory wage of 45,000
 * - non-Saudis pay no employee share; their GOSI is employer-only
 */
import type {
  AttendanceLog,
  Employee,
  LeaveRequest,
} from '@/lib/supabase/types';

/** GOSI employee share for Saudi nationals: 9% pension + 0.75% SANED. */
export const GOSI_EMPLOYEE_RATE = 0.0975;
/** Contributory wage ceiling; above this the share stops growing. */
export const GOSI_WAGE_CAP = 45_000;
/** Labor Law art. 107: overtime is the hourly wage plus 50%. */
export const OVERTIME_MULTIPLIER = 1.5;
/** Saudi payroll convention: a month is 30 days for daily rates. */
export const DAILY_DIVISOR = 30;
export const HOURS_PER_DAY = 8;

export type PayrollWarning =
  | 'missing_salary'
  | 'missing_nationality'
  | 'future_period'
  | 'no_workdays'
  | 'not_started';

export interface PayrollSettings {
  /** First day of the month, YYYY-MM-01. */
  periodMonth: string;
  /**
   * Today. Absence is only counted up to this day: a day that has
   * not happened yet cannot be an absence, and a mid-month preview
   * would otherwise deduct for the whole rest of the month.
   */
  todayIso: string;
  /** Company non-working days as JS getUTCDay() numbers. */
  weekendDays: number[];
  overtimeMultiplier?: number;
  hoursPerDay?: number;
  dailyDivisor?: number;
  gosiRate?: number;
  gosiCap?: number;
}

export interface PayrollDayCounts {
  present: number;
  paidLeave: number;
  unpaidLeave: number;
  absent: number;
  /** Scheduled days considered, after weekends / pre-hire days. */
  scheduled: number;
}

/**
 * The days a report or a payroll run should consider. Explicit
 * `from`/`to` rather than a month, so the Reports page can ask
 * about any range with the same code the payroll engine uses.
 */
export interface DayWindow {
  from: string;
  to: string;
  /** Days after this one have not happened, so cannot be absence. */
  todayIso: string;
  /** Company non-working days as JS getUTCDay() numbers. */
  weekendDays: number[];
}

export interface PayslipDraft {
  employeeId: string;
  employeeName: string;
  periodMonth: string;
  base: number;
  allowances: number;
  overtime: number;
  /** Absence + unpaid leave. GOSI is reported separately. */
  deductions: number;
  gosiEmployee: number;
  net: number;
  /** Extra detail for the review screen and the payslip. */
  overtimeHours: number;
  absentDays: number;
  unpaidLeaveDays: number;
  paidLeaveDays: number;
  presentDays: number;
  warnings: PayrollWarning[];
}

/** Round to fils, avoiding float drift like 0.1 + 0.2. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function isSaudi(nationality: string | null | undefined): boolean {
  // The column defaults to 'Saudi', so a missing value is treated as
  // Saudi rather than silently skipping a contribution that is owed.
  if (nationality == null || nationality.trim() === '') return true;
  const n = nationality.trim().toLowerCase();
  return (
    n === 'saudi' ||
    n === 'saudi arabia' ||
    n === 'ksa' ||
    n === 'سعودي' ||
    n === 'السعودية' ||
    n === 'المملكة العربية السعودية'
  );
}

/** First day of the month containing `iso`. */
export function monthStartOf(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

/** Number of calendar days in the month that starts at `monthStart`. */
export function daysInMonth(monthStart: string): number {
  const [y, m] = monthStart.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Last calendar day of the month that starts at `monthStart`. */
export function monthEndOf(monthStart: string): string {
  const days = daysInMonth(monthStart);
  return `${monthStart.slice(0, 8)}${String(days).padStart(2, '0')}`;
}

function isoAt(monthStart: string, dayOffset: number): string {
  const d = new Date(`${monthStart}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dayOffset);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `a` to `b`; negative when b is earlier. */
export function daysBetweenIso(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
  return Math.round((tb - ta) / 86_400_000);
}

/**
 * Whether this employee belongs in the run at all.
 *
 * A terminated or inactive employee is excluded: the schema records
 * the status but not the date it changed, so paying them requires a
 * human decision rather than a guess. Someone hired after the period
 * is excluded for the same reason — they were not employed yet.
 */
export function isPayable(
  employee: Pick<Employee, 'status' | 'hire_date'>,
  periodMonth: string
): boolean {
  if (employee.status !== 'active') return false;
  if (employee.hire_date && employee.hire_date > monthEndOf(periodMonth)) {
    return false;
  }
  return true;
}

/**
 * Classify every scheduled day of the period.
 *
 * A day is present, on paid leave, on unpaid leave, or absent — one
 * bucket only. That exclusivity is what stops unpaid leave being
 * deducted twice, once as absence and once as unpaid leave.
 */
export function countDays(
  employee: Pick<Employee, 'id' | 'hire_date'>,
  logs: AttendanceLog[],
  leaves: LeaveRequest[],
  settings: PayrollSettings
): PayrollDayCounts {
  return countDaysInWindow(employee, logs, leaves, {
    from: monthStartOf(settings.periodMonth),
    to: monthEndOf(settings.periodMonth),
    todayIso: settings.todayIso,
    weekendDays: settings.weekendDays,
  });
}

/** The same classification over an arbitrary range, for reports. */
export function countDaysInWindow(
  employee: Pick<Employee, 'id' | 'hire_date'>,
  logs: AttendanceLog[],
  leaves: LeaveRequest[],
  window: DayWindow
): PayrollDayCounts {
  const periodStart = window.from;
  const periodEnd = window.to;
  const lastDay = periodEnd < window.todayIso ? periodEnd : window.todayIso;
  const weekend = window.weekendDays;

  const logsByDate = new Map<string, AttendanceLog>();
  for (const log of logs) {
    if (log.employee_id !== employee.id) continue;
    if (log.work_date < periodStart || log.work_date > periodEnd) continue;
    logsByDate.set(log.work_date, log);
  }

  const approved = leaves.filter(
    (l) => l.employee_id === employee.id && l.status === 'approved'
  );

  const counts: PayrollDayCounts = {
    present: 0,
    paidLeave: 0,
    unpaidLeave: 0,
    absent: 0,
    scheduled: 0,
  };

  if (lastDay < periodStart) return counts;

  for (let day = periodStart; day <= lastDay; day = isoAt(day, 1)) {
    // Before the hire date the employee was not on the payroll yet.
    if (employee.hire_date && day < employee.hire_date) continue;

    const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (weekend.includes(dow)) continue;

    const log = logsByDate.get(day);
    // An explicit holiday is neither work nor absence.
    if (log?.status === 'holiday') continue;

    counts.scheduled += 1;

    const leave = approved.find(
      (l) => l.start_date <= day && (l.end_date ?? l.start_date) >= day
    );

    if (leave) {
      if (leave.type === 'unpaid') counts.unpaidLeave += 1;
      else counts.paidLeave += 1;
      continue;
    }

    // A log saying "leave" without an approved request is still not
    // an absence; it is a booking someone has not reconciled yet.
    if (log?.status === 'leave') {
      counts.paidLeave += 1;
      continue;
    }

    if (log?.check_in_at) {
      counts.present += 1;
    } else {
      counts.absent += 1;
    }
  }

  return counts;
}

/**
 * Overtime hours: minutes worked beyond the contractual day, summed.
 *
 * Only days the employee actually attended count — a `worked_minutes`
 * value on a day with no check-in is corrupt data, not overtime.
 */
export function overtimeHours(
  logs: AttendanceLog[],
  employeeId: string,
  periodMonth: string,
  hoursPerDay: number
): number {
  const start = monthStartOf(periodMonth);
  const end = monthEndOf(periodMonth);
  const threshold = hoursPerDay * 60;

  const minutes = logs
    .filter(
      (l) =>
        l.employee_id === employeeId &&
        l.work_date >= start &&
        l.work_date <= end &&
        l.check_in_at !== null
    )
    .reduce((sum, l) => sum + Math.max(0, (l.worked_minutes ?? 0) - threshold), 0);

  return round2(minutes / 60);
}

/**
 * The fraction of the month the employee was actually employed.
 *
 * Saudi practice prorates a partial month across 30 calendar days;
 * someone hired on the 16th of a 30-day month earns half a month.
 */
export function employmentRatio(
  hireDate: string | null,
  periodMonth: string
): number {
  if (!hireDate) return 1;
  const start = monthStartOf(periodMonth);
  const end = monthEndOf(periodMonth);
  if (hireDate <= start) return 1;
  if (hireDate > end) return 0;
  const total = daysInMonth(start);
  const missed = daysBetweenIso(start, hireDate);
  return round2((total - missed) / total);
}

/** Compute one employee's payslip for the period. */
export function computePayslip(
  employee: Employee,
  logs: AttendanceLog[],
  leaves: LeaveRequest[],
  settings: PayrollSettings
): PayslipDraft {
  const overtimeMultiplier = settings.overtimeMultiplier ?? OVERTIME_MULTIPLIER;
  const hoursPerDay = settings.hoursPerDay ?? HOURS_PER_DAY;
  const dailyDivisor = settings.dailyDivisor ?? DAILY_DIVISOR;
  const gosiRate = settings.gosiRate ?? GOSI_EMPLOYEE_RATE;
  const gosiCap = settings.gosiCap ?? GOSI_WAGE_CAP;

  const periodMonth = monthStartOf(settings.periodMonth);
  const ratio = employmentRatio(employee.hire_date, periodMonth);

  const monthlyBase = Number(employee.base_salary ?? 0);
  const housing = Number(employee.housing_allowance ?? 0);
  const transport = Number(employee.transport_allowance ?? 0);
  const other = Number(employee.other_allowance ?? 0);
  const monthlyAllowances = housing + transport + other;

  const base = round2(monthlyBase * ratio);
  const allowances = round2(monthlyAllowances * ratio);

  const counts = countDays(employee, logs, leaves, settings);
  const otHours = overtimeHours(logs, employee.id, periodMonth, hoursPerDay);

  // The hourly rate always uses the full monthly wage: an employee
  // hired mid-month is not paid double for working the days they did.
  const hourlyRate =
    (monthlyBase + monthlyAllowances) / (dailyDivisor * hoursPerDay);
  const overtime = round2(otHours * hourlyRate * overtimeMultiplier);

  // Daily rate for absence and unpaid leave, likewise on the full
  // monthly wage — the employee is docked a day's pay, not a
  // prorated day's pay.
  const dailyRate = (monthlyBase + monthlyAllowances) / dailyDivisor;
  const deductions = round2(
    dailyRate * (counts.absent + counts.unpaidLeave)
  );

  // GOSI is on basic + housing only, at the prorated wage, capped.
  const contributory = Math.min(base + round2(housing * ratio), gosiCap);
  const gosiEmployee = isSaudi(employee.nationality)
    ? round2(contributory * gosiRate)
    : 0;

  const net = round2(base + allowances + overtime - deductions - gosiEmployee);

  const warnings: PayrollWarning[] = [];
  if (monthlyBase <= 0) warnings.push('missing_salary');
  if (employee.nationality == null) warnings.push('missing_nationality');
  if (periodMonth > settings.todayIso) warnings.push('future_period');
  if (counts.scheduled === 0) warnings.push('no_workdays');
  if (employee.hire_date && employee.hire_date > monthEndOf(periodMonth)) {
    warnings.push('not_started');
  }

  return {
    employeeId: employee.id,
    employeeName: employee.full_name ?? '—',
    periodMonth,
    base,
    allowances,
    overtime,
    deductions,
    gosiEmployee,
    net,
    overtimeHours: otHours,
    absentDays: counts.absent,
    unpaidLeaveDays: counts.unpaidLeave,
    paidLeaveDays: counts.paidLeave,
    presentDays: counts.present,
    warnings,
  };
}

/** Compute a whole company's draft payroll for the period. */
export function computePayroll(
  employees: Employee[],
  logs: AttendanceLog[],
  leaves: LeaveRequest[],
  settings: PayrollSettings
): PayslipDraft[] {
  return employees
    .filter((e) => isPayable(e, settings.periodMonth))
    .map((e) => computePayslip(e, logs, leaves, settings))
    .sort((a, b) => a.employeeName.localeCompare(b.employeeName));
}

export interface PayrollTotals {
  base: number;
  allowances: number;
  overtime: number;
  deductions: number;
  gosiEmployee: number;
  net: number;
}

export function payrollTotals(drafts: PayslipDraft[]): PayrollTotals {
  return drafts.reduce<PayrollTotals>(
    (sum, d) => ({
      base: sum.base + d.base,
      allowances: sum.allowances + d.allowances,
      overtime: sum.overtime + d.overtime,
      deductions: sum.deductions + d.deductions,
      gosiEmployee: sum.gosiEmployee + d.gosiEmployee,
      net: sum.net + d.net,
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

/** A month input value such as "2026-10" for the period picker. */
export function periodMonthInput(periodMonth: string): string {
  return periodMonth.slice(0, 7);
}

/** Turn a month input value into the first-day date the schema stores. */
export function periodMonthFromInput(value: string): string {
  return `${value.slice(0, 7)}-01`;
}
