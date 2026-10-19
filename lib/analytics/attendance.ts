/**
 * Manager dashboard analytics (FR-6.4).
 *
 * Pure functions over an employee's own rows so the numbers can be
 * unit-tested without a database, a DOM, or a clock — the chart
 * components stay presentational.
 */
import type {
  AttendanceLog,
  BreakRow,
  Employee,
  LeaveRequest,
} from '@/lib/supabase/types';

export interface TrendPoint {
  /** ISO date — the stable identity of a bar. The label repeats:
   *  a 14-day window shows every weekday twice, so it cannot be
   *  the key or React will render seven bars instead of fourteen. */
  date: string;
  label: string;
  present: number;
  absent: number;
}

export interface RankedRow {
  employeeId: string;
  name: string;
  value: number;
}

/**
 * Present vs absent for the last `days` days, oldest first.
 *
 * Only days on or before today are produced: a future day would
 * render as "absent" for everyone, which reads as a crisis.
 */
export function buildAttendanceTrend(
  logs: AttendanceLog[],
  employees: Employee[],
  days: number,
  todayIso: string,
  labelFor: (iso: string) => string,
  /** The company's own non-working days, as JS getUTCDay()
   *  numbers. Saudi defaults to Friday (5) and Saturday (6);
   *  a company that works Saturdays passes [5] instead. */
  weekendDays: number[] = [5, 6]
): TrendPoint[] {
  const active = employees.filter(
    (e) => e.status === 'active' && e.role === 'employee'
  );

  const points: TrendPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const iso = shiftIso(todayIso, -i);
    const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
    const weekend = weekendDays.includes(dow);

    const dayLogs = logs.filter((l) => l.work_date === iso);
    const present = dayLogs.filter((l) => l.check_in_at !== null).length;

    points.push({
      date: iso,
      label: labelFor(iso),
      // Nobody is "absent" on the weekend — the company is closed.
      present,
      absent: weekend ? 0 : Math.max(0, active.length - present),
    });
  }
  return points;
}

/** Total late minutes per employee, worst first. */
export function buildLateness(
  logs: AttendanceLog[],
  employees: Employee[],
  sinceIso: string
): RankedRow[] {
  const empById = new Map(employees.map((e) => [e.id, e]));
  const totals = new Map<string, number>();

  for (const l of logs) {
    if (l.work_date < sinceIso) continue;
    const minutes = l.late_minutes ?? 0;
    if (minutes <= 0) continue;
    totals.set(l.employee_id, (totals.get(l.employee_id) ?? 0) + minutes);
  }

  return [...totals.entries()]
    .map(([employeeId, value]) => ({
      employeeId,
      name: empById.get(employeeId)?.full_name ?? '—',
      value,
    }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Overtime hours per employee from worked minutes past the
 * contractual daily threshold.
 */
export function buildOvertime(
  logs: AttendanceLog[],
  employees: Employee[],
  sinceIso: string,
  dailyThresholdMinutes = 480
): RankedRow[] {
  const empById = new Map(employees.map((e) => [e.id, e]));
  const totals = new Map<string, number>();

  for (const l of logs) {
    if (l.work_date < sinceIso) continue;
    const worked = l.worked_minutes ?? 0;
    const extra = worked - dailyThresholdMinutes;
    if (extra <= 0) continue;
    totals.set(l.employee_id, (totals.get(l.employee_id) ?? 0) + extra);
  }

  return [...totals.entries()]
    .map(([employeeId, minutes]) => ({
      employeeId,
      name: empById.get(employeeId)?.full_name ?? '—',
      // Round to 2dp so 95 minutes reads as 1.58 h, not 1.6 h.
      value: Math.round((minutes / 60) * 100) / 100,
    }))
    .sort((a, b) => b.value - a.value);
}

/** Minutes an employee spent on break, summed over the window. */
export function totalBreakMinutes(
  breaks: BreakRow[],
  employeeId: string,
  sinceIso: string
): number {
  return breaks
    .filter((b) => b.employee_id === employeeId && b.work_date >= sinceIso)
    .reduce((sum, b) => {
      const start = new Date(b.started_at).getTime();
      const end = b.ended_at ? new Date(b.ended_at).getTime() : start;
      return sum + Math.max(0, Math.round((end - start) / 60000));
    }, 0);
}

/** Approved leave days in the window, for the payroll deductions. */
export function approvedLeaveDays(
  leaves: LeaveRequest[],
  employeeId: string,
  periodStartIso: string,
  periodEndIso: string
): number {
  return leaves
    .filter(
      (l) =>
        l.employee_id === employeeId &&
        l.status === 'approved' &&
        l.start_date <= periodEndIso &&
        (l.end_date ?? l.start_date) >= periodStartIso
    )
    .reduce(
      (sum, l) =>
        sum + daysInclusive(l.start_date, l.end_date ?? l.start_date),
      0
    );
}

function daysInclusive(startIso: string, endIso: string): number {
  const start = new Date(`${startIso}T00:00:00Z`).getTime();
  const end = new Date(`${endIso}T00:00:00Z`).getTime();
  return Math.max(1, Math.round((end - start) / 86400000) + 1);
}

/** ISO date shifted by `offset` days, without touching time zones. */
export function shiftIso(iso: string, offset: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

/** ISO date `days` before `iso`. */
export function daysBefore(iso: string, days: number): string {
  return shiftIso(iso, -days);
}

/** First day of the month containing `iso`. */
export function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

/** Last day of the month containing `iso`. */
export function monthEnd(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  return last.toISOString().slice(0, 10);
}