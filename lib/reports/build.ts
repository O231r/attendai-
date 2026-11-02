/**
 * Report builders (FR-5.10).
 *
 * Pure functions that turn stored rows into a table of raw values.
 * Dates stay ISO and money stays numeric: the view formats them for
 * the screen, and the CSV export formats them for Excel. Formatting
 * inside the builder would mean the browser copy and the download
 * could disagree.
 */
import type {
  AttendanceLog,
  Contract,
  Employee,
  LeaveRequest,
} from '@/lib/supabase/types';
import type { DayWindow } from '@/lib/payroll/calculate';
import { countDaysInWindow, round2 } from '@/lib/payroll/calculate';
import type { PayrollRow } from '@/lib/payroll/rows';
import { daysUntilEnd, derivedStatus } from '@/lib/contracts/rules';

export type ReportColumnFormat =
  | 'text'
  | 'date'
  | 'time'
  | 'number'
  | 'money'
  | 'hours'
  | 'minutes'
  | 'status'
  | 'leaveType'
  | 'contractType'
  | 'payrollStatus';

export interface ReportColumn {
  /** Translation key under `reports.columns`. */
  key: string;
  format: ReportColumnFormat;
}

export interface ReportTable {
  columns: ReportColumn[];
  rows: (string | number)[][];
}

export type ReportKind =
  | 'daily'
  | 'monthly'
  | 'lateness'
  | 'leave'
  | 'overtime'
  | 'contracts'
  | 'payroll';

export const REPORT_KINDS: ReportKind[] = [
  'daily',
  'monthly',
  'lateness',
  'leave',
  'overtime',
  'contracts',
  'payroll',
];

const HOURS_PER_DAY = 8;

function active(employees: Employee[]): Employee[] {
  return employees
    .filter((e) => e.status === 'active')
    .sort((a, b) =>
      (a.full_name ?? '').localeCompare(b.full_name ?? '')
    );
}

function byId(employees: Employee[]): Map<string, Employee> {
  return new Map(employees.map((e) => [e.id, e]));
}

function nameOf(map: Map<string, Employee>, id: string): string {
  return map.get(id)?.full_name ?? id.slice(0, 8) + '…';
}

/** Attendance for one day, one row per active employee. */
export function dailyReport(
  logs: AttendanceLog[],
  employees: Employee[],
  date: string
): ReportTable {
  const logByEmployee = new Map<string, AttendanceLog>();
  for (const log of logs) {
    if (log.work_date === date) logByEmployee.set(log.employee_id, log);
  }

  return {
    columns: [
      { key: 'employee', format: 'text' },
      { key: 'status', format: 'status' },
      { key: 'checkIn', format: 'time' },
      { key: 'checkOut', format: 'time' },
      { key: 'lateMinutes', format: 'minutes' },
      { key: 'workedMinutes', format: 'minutes' },
    ],
    rows: active(employees).map((e) => {
      const log = logByEmployee.get(e.id);
      return [
        e.full_name ?? '—',
        log?.status ?? 'absent',
        log?.check_in_at ?? '',
        log?.check_out_at ?? '',
        log?.late_minutes ?? 0,
        log?.worked_minutes ?? 0,
      ];
    }),
  };
}

function overtimeMinutes(
  logs: AttendanceLog[],
  employeeId: string,
  from: string,
  to: string
): number {
  const threshold = HOURS_PER_DAY * 60;
  return logs
    .filter(
      (l) =>
        l.employee_id === employeeId &&
        l.work_date >= from &&
        l.work_date <= to &&
        l.check_in_at !== null
    )
    .reduce((sum, l) => sum + Math.max(0, (l.worked_minutes ?? 0) - threshold), 0);
}

/** Per-employee totals for a date range. */
export function monthlyReport(
  logs: AttendanceLog[],
  leaves: LeaveRequest[],
  employees: Employee[],
  window: DayWindow
): ReportTable {
  return {
    columns: [
      { key: 'employee', format: 'text' },
      { key: 'presentDays', format: 'number' },
      { key: 'lateDays', format: 'number' },
      { key: 'absentDays', format: 'number' },
      { key: 'leaveDays', format: 'number' },
      { key: 'workedHours', format: 'hours' },
      { key: 'overtimeHours', format: 'hours' },
    ],
    rows: active(employees).map((e) => {
      const counts = countDaysInWindow(e, logs, leaves, window);
      const own = logs.filter(
        (l) =>
          l.employee_id === e.id &&
          l.work_date >= window.from &&
          l.work_date <= window.to
      );
      const lateDays = own.filter((l) => (l.late_minutes ?? 0) > 0).length;
      const workedMinutes = own.reduce(
        (sum, l) => sum + (l.worked_minutes ?? 0),
        0
      );
      return [
        e.full_name ?? '—',
        counts.present,
        lateDays,
        counts.absent,
        counts.paidLeave + counts.unpaidLeave,
        round2(workedMinutes / 60),
        round2(overtimeMinutes(own, e.id, window.from, window.to) / 60),
      ];
    }),
  };
}

/** Late incidents and minutes, worst first. */
export function latenessReport(
  logs: AttendanceLog[],
  employees: Employee[],
  from: string,
  to: string
): ReportTable {
  const map = byId(employees);
  const inRange = logs.filter(
    (l) => l.work_date >= from && l.work_date <= to
  );

  const totals = new Map<string, { incidents: number; minutes: number; worst: number }>();
  for (const log of inRange) {
    const late = log.late_minutes ?? 0;
    if (late <= 0) continue;
    const row = totals.get(log.employee_id) ?? {
      incidents: 0,
      minutes: 0,
      worst: 0,
    };
    row.incidents += 1;
    row.minutes += late;
    row.worst = Math.max(row.worst, late);
    totals.set(log.employee_id, row);
  }

  return {
    columns: [
      { key: 'employee', format: 'text' },
      { key: 'lateIncidents', format: 'number' },
      { key: 'lateMinutes', format: 'minutes' },
      { key: 'averageLate', format: 'minutes' },
      { key: 'worstLate', format: 'minutes' },
    ],
    rows: [...totals.entries()]
      .map(([id, v]) => [
        nameOf(map, id),
        v.incidents,
        v.minutes,
        Math.round(v.minutes / v.incidents),
        v.worst,
      ])
      .sort((a, b) => Number(b[2]) - Number(a[2])),
  };
}

/** Approved and pending requests overlapping the range. */
export function leaveReport(
  leaves: LeaveRequest[],
  employees: Employee[],
  from: string,
  to: string
): ReportTable {
  const map = byId(employees);

  return {
    columns: [
      { key: 'employee', format: 'text' },
      { key: 'leaveType', format: 'leaveType' },
      { key: 'startDate', format: 'date' },
      { key: 'endDate', format: 'date' },
      { key: 'days', format: 'number' },
      { key: 'status', format: 'status' },
    ],
    rows: leaves
      .filter(
        (l) =>
          l.start_date <= to && (l.end_date ?? l.start_date) >= from
      )
      .sort((a, b) => a.start_date.localeCompare(b.start_date))
      .map((l) => [
        nameOf(map, l.employee_id),
        l.type,
        l.start_date,
        l.end_date,
        Number(l.days),
        l.status,
      ]),
  };
}

/** Overtime hours per employee, largest first. */
export function overtimeReport(
  logs: AttendanceLog[],
  employees: Employee[],
  from: string,
  to: string
): ReportTable {
  const rows = active(employees)
    .map((e) => [
      e.full_name ?? '—',
      round2(overtimeMinutes(logs, e.id, from, to) / 60),
    ])
    .filter((r) => Number(r[1]) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]));

  return {
    columns: [
      { key: 'employee', format: 'text' },
      { key: 'overtimeHours', format: 'hours' },
    ],
    rows,
  };
}

/** Contracts still on file, with days left and derived status. */
export function contractReport(
  contracts: Contract[],
  employees: Employee[],
  todayIso: string
): ReportTable {
  const map = byId(employees);

  return {
    columns: [
      { key: 'employee', format: 'text' },
      { key: 'contractType', format: 'contractType' },
      { key: 'startDate', format: 'date' },
      { key: 'endDate', format: 'date' },
      { key: 'daysLeft', format: 'number' },
      { key: 'status', format: 'status' },
    ],
    rows: [...contracts]
      .sort((a, b) => (a.end_date ?? '9999').localeCompare(b.end_date ?? '9999'))
      .map((c) => [
        nameOf(map, c.employee_id),
        c.type,
        c.start_date,
        c.end_date ?? '',
        daysUntilEnd(c, todayIso) ?? '',
        derivedStatus(c, todayIso),
      ]),
  };
}

/** The payroll review table, for the month's report. */
export function payrollReport(rows: PayrollRow[]): ReportTable {
  return {
    columns: [
      { key: 'employee', format: 'text' },
      { key: 'base', format: 'money' },
      { key: 'allowances', format: 'money' },
      { key: 'overtime', format: 'money' },
      { key: 'deductions', format: 'money' },
      { key: 'gosiEmployee', format: 'money' },
      { key: 'net', format: 'money' },
      { key: 'payrollStatus', format: 'payrollStatus' },
    ],
    rows: rows.map((r) => [
      r.employeeName,
      r.base,
      r.allowances,
      r.overtime,
      r.deductions,
      r.gosiEmployee,
      r.net,
      r.status,
    ]),
  };
}

/** Build whichever report the picker asked for. */
export function buildReport(
  kind: ReportKind,
  data: {
    employees: Employee[];
    logs: AttendanceLog[];
    leaves: LeaveRequest[];
    contracts: Contract[];
    payroll: PayrollRow[];
    from: string;
    to: string;
    todayIso: string;
    weekendDays: number[];
  }
): ReportTable {
  const window: DayWindow = {
    from: data.from,
    to: data.to,
    todayIso: data.todayIso,
    weekendDays: data.weekendDays,
  };

  switch (kind) {
    case 'daily':
      return dailyReport(data.logs, data.employees, data.to);
    case 'monthly':
      return monthlyReport(
        data.logs,
        data.leaves,
        data.employees,
        window
      );
    case 'lateness':
      return latenessReport(data.logs, data.employees, data.from, data.to);
    case 'leave':
      return leaveReport(data.leaves, data.employees, data.from, data.to);
    case 'overtime':
      return overtimeReport(data.logs, data.employees, data.from, data.to);
    case 'contracts':
      return contractReport(data.contracts, data.employees, data.todayIso);
    case 'payroll':
      return payrollReport(data.payroll);
  }
}
