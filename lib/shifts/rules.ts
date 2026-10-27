/**
 * Shift-planner rules (FR-4.1–4.4).
 *
 * Pure date/time helpers keep the weekly grid, drag-and-drop and
 * server validation in agreement. Week starts on Sunday, matching
 * the Saudi working week.
 */
import type {
  Employee,
  LeaveRequest,
  Shift,
  ShiftAssignment,
} from '@/lib/supabase/types';

export type ShiftConflict =
  | 'employee_inactive'
  | 'shift_missing'
  | 'leave_overlap'
  | 'double_assignment';

export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

export function minutesToTime(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(
    normalized % 60
  ).padStart(2, '0')}`;
}

export function shortTime(time: string): string {
  return time.slice(0, 5);
}

export function shiftDurationMinutes(
  shift: Pick<Shift, 'start_time' | 'end_time' | 'crosses_midnight'>
): number {
  const start = timeToMinutes(shift.start_time);
  const end = timeToMinutes(shift.end_time);
  const raw = shift.crosses_midnight || end <= start ? end + 1440 - start : end - start;
  return Math.max(0, raw);
}

export function shiftCrossesMidnight(
  start: string,
  end: string
): boolean {
  return timeToMinutes(end) <= timeToMinutes(start);
}

export function shiftTimeLabel(
  shift: Pick<Shift, 'start_time' | 'end_time' | 'crosses_midnight'>
): string {
  return `${shortTime(shift.start_time)}–${shortTime(shift.end_time)}${
    shift.crosses_midnight ? ' +1' : ''
  }`;
}

export function parseIsoDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

export function addDaysIso(iso: string, days: number): string {
  const date = parseIsoDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Sunday of the week containing `iso`. */
export function startOfWeekIso(iso: string): string {
  const date = parseIsoDate(iso);
  return addDaysIso(iso, -date.getUTCDay());
}

export function weekDates(startIso: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDaysIso(startIso, index));
}

export function isWeekend(iso: string, weekendDays: number[]): boolean {
  return weekendDays.includes(parseIsoDate(iso).getUTCDay());
}

export function assignmentOnDate(
  employeeId: string,
  workDate: string,
  assignments: ShiftAssignment[]
): ShiftAssignment | null {
  return (
    assignments.find(
      (assignment) =>
        assignment.employee_id === employeeId &&
        assignment.work_date === workDate
    ) ?? null
  );
}

export function approvedLeaveOnDate(
  employeeId: string,
  workDate: string,
  leaves: LeaveRequest[]
): LeaveRequest | null {
  return (
    leaves.find(
      (leave) =>
        leave.employee_id === employeeId &&
        leave.status === 'approved' &&
        leave.start_date <= workDate &&
        leave.end_date >= workDate
    ) ?? null
  );
}

export function shiftConflicts(input: {
  employee: Pick<Employee, 'id' | 'status'> | null | undefined;
  shift: Pick<Shift, 'id'> | null | undefined;
  workDate: string;
  leaves: LeaveRequest[];
  assignments: ShiftAssignment[];
  /** The row being replaced, if this is an edit. */
  currentAssignmentId?: string | null;
}): ShiftConflict[] {
  const conflicts: ShiftConflict[] = [];
  if (!input.employee || input.employee.status !== 'active') {
    conflicts.push('employee_inactive');
  }
  if (!input.shift) conflicts.push('shift_missing');
  if (
    input.employee &&
    approvedLeaveOnDate(input.employee.id, input.workDate, input.leaves)
  ) {
    conflicts.push('leave_overlap');
  }
  const existing = input.employee
    ? assignmentOnDate(input.employee.id, input.workDate, input.assignments)
    : null;
  if (existing && existing.id !== input.currentAssignmentId) {
    conflicts.push('double_assignment');
  }
  return conflicts;
}

export interface PlannerPerson {
  employee: Employee;
  assignments: Record<string, ShiftAssignment | null>;
}

/** Build the employee rows for the week grid. */
export function plannerRows(
  employees: Employee[],
  dates: string[],
  assignments: ShiftAssignment[]
): PlannerPerson[] {
  const byEmployee = new Map<string, ShiftAssignment[]>();
  for (const assignment of assignments) {
    if (!dates.includes(assignment.work_date)) continue;
    const list = byEmployee.get(assignment.employee_id) ?? [];
    list.push(assignment);
    byEmployee.set(assignment.employee_id, list);
  }

  return employees
    .filter((employee) => employee.status === 'active')
    .sort((a, b) =>
      (a.full_name ?? a.email ?? '').localeCompare(
        b.full_name ?? b.email ?? ''
      )
    )
    .map((employee) => {
      const row: PlannerPerson = {
        employee,
        assignments: {},
      };
      for (const date of dates) {
        row.assignments[date] =
          assignmentOnDate(employee.id, date, byEmployee.get(employee.id) ?? []) ??
          null;
      }
      return row;
    });
}

export function formatWeekRange(
  startIso: string,
  locale: string
): string {
  const end = addDaysIso(startIso, 6);
  const fmt = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `${fmt.format(parseIsoDate(startIso))} – ${fmt.format(parseIsoDate(end))}`;
}
