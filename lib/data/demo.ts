/**
 * Demo data selectors — mirrors the shapes returned by
 * lib/data/live.server.ts, but derives everything from the
 * local Demo store (lib/demo).
 *
 * IMPORTANT (Spec Section 6): the demo store lives in
 * localStorage, so these selectors only work in the BROWSER.
 * Server Components must never call them (they would throw
 * DEMO_NOT_ACTIVE) — demo screens render through
 * `DemoScreen`, which supplies the state on the client after
 * mount. The `attendai_demo` cookie only tells the server
 * WHICH screens to serve, never the data itself.
 */
import type { DemoState } from '@/lib/demo/seed';
import type {
  AttendanceLog,
  Bill,
  Branch,
  BreakRow,
  Company,
  Contract,
  Employee,
  LeaveRequest,
  NotificationRow,
  Payslip,
  Shift,
  ShiftAssignment,
} from '@/lib/supabase/types';
import { isoDaysFromNow, todayInZone } from '@/lib/dates';

export interface MyTodayData {
  profile: Employee;
  company: Company;
  assignment: ShiftAssignment | null;
  shift: Shift | null;
  branch: Branch | null;
  log: AttendanceLog | null;
  openBreak: BreakRow | null;
}

export function selectDemoMyTodayData(s: DemoState): MyTodayData {
  const today = todayInZone();
  const assignment =
    s.assignments.find(
      (a) => a.employee_id === s.profile.id && a.work_date === today
    ) ?? null;
  const shift = assignment
    ? (s.shifts.find((sh) => sh.id === assignment.shift_id) ?? null)
    : (s.shifts[0] ?? null);
  const branch = assignment?.branch_id
    ? (s.branches.find((b) => b.id === assignment.branch_id) ?? null)
    : (s.branches[0] ?? null);
  const log =
    s.attendance.find(
      (a) => a.employee_id === s.profile.id && a.work_date === today
    ) ?? null;
  const openBreak =
    s.breaks.find(
      (b) =>
        b.employee_id === s.profile.id &&
        b.work_date === today &&
        b.ended_at === null
    ) ?? null;
  return {
    profile: s.profile,
    company: s.company,
    assignment,
    shift,
    branch,
    log,
    openBreak,
  };
}

export interface CompanyTodayData {
  company: Company;
  employees: Employee[];
  logs: (AttendanceLog & { employee: Employee | null })[];
  openBreaks: (BreakRow & { employee: Employee | null })[];
  pendingLeaves: (LeaveRequest & { employee: Employee | null })[];
  expiringContracts: (Contract & { employee: Employee | null })[];
  unlinked: Employee[];
  missedCheckouts: (AttendanceLog & { employee: Employee | null })[];
}

export function selectDemoCompanyTodayData(
  s: DemoState
): CompanyTodayData {
  const today = todayInZone();
  const empById = new Map(s.employees.map((e) => [e.id, e]));

  const logs = s.attendance
    .filter((a) => a.work_date === today)
    .map((a) => ({ ...a, employee: empById.get(a.employee_id) ?? null }));

  const openBreaks = s.breaks
    .filter((b) => b.work_date === today && b.ended_at === null)
    .map((b) => ({ ...b, employee: empById.get(b.employee_id) ?? null }));

  const pendingLeaves = s.leaves
    .filter((l) => l.status === 'pending')
    .map((l) => ({ ...l, employee: empById.get(l.employee_id) ?? null }));

  const in90 = isoDaysFromNow(90).slice(0, 10);
  const expiringContracts = s.contracts
    .filter(
      (c) =>
        c.status === 'active' &&
        c.end_date !== null &&
        c.end_date >= today &&
        c.end_date <= in90
    )
    .map((c) => ({ ...c, employee: empById.get(c.employee_id) ?? null }));

  const unlinked = s.employees.filter((e) => !e.department || !e.position);

  const missedCheckouts = logs.filter((l) => l.check_in_at && !l.check_out_at);

  return {
    company: s.company,
    employees: s.employees,
    logs,
    openBreaks,
    pendingLeaves,
    expiringContracts,
    unlinked,
    missedCheckouts,
  };
}

export function selectDemoMyAttendance(
  s: DemoState,
  limit = 30
): AttendanceLog[] {
  return s.attendance
    .filter((a) => a.employee_id === s.profile.id)
    .sort((a, b) => b.work_date.localeCompare(a.work_date))
    .slice(0, limit);
}

export function selectDemoMyLeaves(s: DemoState): LeaveRequest[] {
  return s.leaves
    .filter((l) => l.employee_id === s.profile.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function selectDemoCompanyLeaves(s: DemoState): LeaveRequest[] {
  return [...s.leaves].sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );
}

export function selectDemoMyContracts(s: DemoState): Contract[] {
  return s.contracts.filter((c) => c.employee_id === s.profile.id);
}

export function selectDemoCompanyContracts(s: DemoState): Contract[] {
  return [...s.contracts].sort((a, b) =>
    b.start_date.localeCompare(a.start_date)
  );
}

export function selectDemoMyPayslips(s: DemoState): Payslip[] {
  return s.payslips.filter((p) => p.employee_id === s.profile.id);
}

export function selectDemoBills(s: DemoState): Bill[] {
  return [...s.bills].sort((a, b) =>
    (a.due_date ?? '').localeCompare(b.due_date ?? '')
  );
}

export function selectDemoEmployees(s: DemoState): Employee[] {
  return s.employees;
}

export function selectDemoBranches(s: DemoState): Branch[] {
  return s.branches;
}

export function selectDemoShifts(s: DemoState): Shift[] {
  return s.shifts;
}

export function selectDemoShiftAssignments(
  s: DemoState
): ShiftAssignment[] {
  return s.assignments;
}

export function selectDemoNotifications(
  s: DemoState
): NotificationRow[] {
  const isManager = s.role === 'manager' || s.role === 'owner';
  return s.notifications
    .filter(
      (n) =>
        isManager ||
        n.employee_id === s.profile.id ||
        n.employee_id === null
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}
/** Everything the AI flags screen needs, straight from the local store. */
export interface AiData {
  flags: DemoState['ai_flags'];
  settings: DemoState['ai_settings'];
  audit: DemoState['ai_audit_log'];
  employeeNames: Record<string, string>;
}

export function selectDemoAi(s: DemoState): AiData {
  return {
    flags: [...s.ai_flags].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    ),
    settings: s.ai_settings,
    audit: s.ai_audit_log,
    employeeNames: Object.fromEntries(
      s.employees.map((employee) => [
        employee.id,
        employee.full_name ?? employee.email ?? 'Employee',
      ])
    ),
  };
}
