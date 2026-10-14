/**
 * Demo data access — mirrors lib/data/live.server.ts but reads from
 * the local Demo store (lib/demo). Used whenever the `attendai_demo`
 * cookie is set (ATTENDAI_SPEC.md Section 6).
 *
 * Async functions are used by Server Components; sync `select*`
 * selectors are used by client components so demo mutations
 * re-render views immediately.
 */
import { getDemoState, getDemoCookie } from '@/lib/demo/store';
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
  Payslip,
  Shift,
  ShiftAssignment,
} from '@/lib/supabase/types';
import { toDateInputValue } from '@/lib/dates';

function state(): DemoState {
  const s = getDemoState();
  if (!s) throw new Error('DEMO_NOT_ACTIVE');
  return s;
}

export interface MyTodayData {
  profile: Employee;
  company: Company;
  assignment: ShiftAssignment | null;
  shift: Shift | null;
  branch: Branch | null;
  log: AttendanceLog | null;
  openBreak: BreakRow | null;
}

export function selectDemoMyTodayData(
  s: DemoState
): MyTodayData {
  const today = toDateInputValue(new Date());
  const assignment =
    s.assignments.find(
      (a) => a.employee_id === s.profile.id && a.work_date === today
    ) ?? null;
  const shift = assignment
    ? s.shifts.find((sh) => sh.id === assignment.shift_id) ?? null
    : s.shifts[0] ?? null;
  const branch = assignment?.branch_id
    ? s.branches.find((b) => b.id === assignment.branch_id) ?? null
    : s.branches[0] ?? null;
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
  const today = toDateInputValue(new Date());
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

  const in90 = toDateInputValue(
    new Date(Date.now() + 90 * 24 * 3600 * 1000)
  );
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

  const missedCheckouts = logs.filter(
    (l) => l.check_in_at && !l.check_out_at
  );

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

export async function getDemoMyTodayData(): Promise<MyTodayData> {
  return selectDemoMyTodayData(state());
}

export async function getDemoCompanyTodayData(): Promise<CompanyTodayData> {
  return selectDemoCompanyTodayData(state());
}

export async function getDemoMyAttendance(limit = 30): Promise<AttendanceLog[]> {
  const s = state();
  return s.attendance
    .filter((a) => a.employee_id === s.profile.id)
    .sort((a, b) => b.work_date.localeCompare(a.work_date))
    .slice(0, limit);
}

export async function getDemoMyLeaves(): Promise<LeaveRequest[]> {
  const s = state();
  return s.leaves
    .filter((l) => l.employee_id === s.profile.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getDemoCompanyLeaves(): Promise<LeaveRequest[]> {
  const s = state();
  return [...s.leaves].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getDemoMyContracts(): Promise<Contract[]> {
  const s = state();
  return s.contracts.filter((c) => c.employee_id === s.profile.id);
}

export async function getDemoCompanyContracts(): Promise<Contract[]> {
  const s = state();
  return [...s.contracts].sort((a, b) => b.start_date.localeCompare(a.start_date));
}

export async function getDemoMyPayslips(): Promise<Payslip[]> {
  const s = state();
  return s.payslips.filter((p) => p.employee_id === s.profile.id);
}

export async function getDemoBills(): Promise<Bill[]> {
  const s = state();
  return [...s.bills].sort((a, b) =>
    (a.due_date ?? '').localeCompare(b.due_date ?? '')
  );
}

export async function getDemoEmployees(): Promise<Employee[]> {
  return state().employees;
}

export async function getDemoBranches(): Promise<Branch[]> {
  return state().branches;
}

export async function getDemoShifts(): Promise<Shift[]> {
  return state().shifts;
}

export async function getDemoShiftAssignments(): Promise<ShiftAssignment[]> {
  return state().assignments;
}

export async function getDemoNotifications() {
  const s = state();
  return s.notifications
    .filter((n) => n.employee_id === s.profile.id || n.employee_id === null)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export { getDemoCookie };
