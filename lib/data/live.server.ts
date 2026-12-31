/**
 * Live (Supabase) data access — SERVER ONLY.
 *
 * Every call goes through `req()` which checks `error` and throws
 * with the server message (ATTENDAI_SPEC.md Section 8, bug #1:
 * errors are surfaced, never swallowed).
 *
 * RLS enforces company scoping in the database; these helpers only
 * read the current user's session cookie (never the service role key).
 */
import { cache } from 'react';
import { createServer } from '@/lib/supabase/server';
import type {
  Account,
  JournalEntry,
  JournalSource,
} from '@/lib/accounting/ledger';
import { round2 } from '@/lib/payroll/calculate';
import type {
  AiAuditRow,
  AiFlagRow,
  AiSettingRow,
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
import { todayInZone } from '@/lib/dates';

async function req<T>(
  promise: PromiseLike<{ data: T | null; error: unknown }>
): Promise<T> {
  const { data, error } = await promise;
  if (error) {
    throw new Error(
      (error as { message?: string })?.message ?? 'supabase_error'
    );
  }
  // Supabase returns null data only alongside errors in
  // practice; every select in this module is a list query.
  return (data ?? []) as T;
}

// `cache()` dedupes identical calls within a single server
// request (layout + page + loaders often ask for the same
// profile/company). It never shares across requests or users.
export const getMyProfile = cache(
  async (): Promise<Employee | null> => {
    const supabase = await createServer();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    return req(
      supabase.from('employees').select('*').eq('id', user.id).limit(1)
    ).then((rows) => rows[0] ?? null);
  }
);

export const getCompany = cache(
  async (id: string): Promise<Company | null> => {
    const supabase = await createServer();
    return req(
      supabase.from('companies').select('*').eq('id', id).limit(1)
    ).then((rows) => rows[0] ?? null);
  }
);

export async function getCompanyEmployees(
  companyId: string
): Promise<Employee[]> {
  const supabase = await createServer();
  return req(
    supabase.from('employees').select('*').eq('company_id', companyId)
  );
}

export async function getCompanyBranches(
  companyId: string
): Promise<Branch[]> {
  const supabase = await createServer();
  return req(
    supabase.from('branches').select('*').eq('company_id', companyId)
  );
}

export async function getCompanyShifts(
  companyId: string
): Promise<Shift[]> {
  const supabase = await createServer();
  return req(
    supabase.from('shifts').select('*').eq('company_id', companyId)
  );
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

export async function getMyTodayData(): Promise<MyTodayData | null> {
  const profile = await getMyProfile();
  if (!profile?.company_id) return null;
  const company = await getCompany(profile.company_id);
  if (!company) return null;

  const supabase = await createServer();
  const today = todayInZone(company.timezone);

  // Independent reads run in one parallel wave; only the
  // assignment-specific shift/branch need the assignment row.
  // The first-branch/first-shift fallbacks are also fetched in
  // the wave and used exactly when the previous serial version
  // would have fallen back to them.
  const [assignment, log, openBreak, fallbackBranch, fallbackShift] =
    await Promise.all([
      req(
        supabase
          .from('shift_assignments')
          .select('*')
          .eq('employee_id', profile.id)
          .eq('work_date', today)
          .limit(1)
      ).then((rows) => rows[0] ?? null),
      req(
        supabase
          .from('attendance_logs')
          .select('*')
          .eq('employee_id', profile.id)
          .eq('work_date', today)
          .limit(1)
      ).then((rows) => rows[0] ?? null),
      req(
        supabase
          .from('breaks')
          .select('*')
          .eq('employee_id', profile.id)
          .eq('work_date', today)
          .is('ended_at', null)
          .limit(1)
      ).then((rows) => rows[0] ?? null),
      req(
        supabase
          .from('branches')
          .select('*')
          .eq('company_id', company.id)
          .limit(1)
      ).then((rows) => rows[0] ?? null),
      req(
        supabase
          .from('shifts')
          .select('*')
          .eq('company_id', company.id)
          .limit(1)
      ).then((rows) => rows[0] ?? null),
    ]);

  const [assignmentShift, assignmentBranch] = await Promise.all([
    assignment?.shift_id
      ? req(
          supabase
            .from('shifts')
            .select('*')
            .eq('id', assignment.shift_id)
            .limit(1)
        ).then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
    assignment?.branch_id
      ? req(
          supabase
            .from('branches')
            .select('*')
            .eq('id', assignment.branch_id)
            .limit(1)
        ).then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
  ]);

  const shift: Shift | null = assignmentShift ?? fallbackShift;
  const branch: Branch | null = assignmentBranch ?? fallbackBranch;

  return { profile, company, assignment, shift, branch, log, openBreak };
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

export async function getCompanyTodayData(
  companyId: string
): Promise<CompanyTodayData> {
  const company = await getCompany(companyId);
  if (!company) throw new Error('company_missing');
  const today = todayInZone(company.timezone);
  // Contracts expiring within 90 days
  const in90 = zonePlusDays(company.timezone, 90);

  const supabase = await createServer();

  // Everything below depends only on the company id (+ timezone
  // dates computed above), so fetch it in one parallel wave
  // instead of six serial round trips — the main source of
  // slow-feeling navigation on this screen.
  const [employees, logs, openBreaks, pendingLeaveRows, contracts] =
    await Promise.all([
      getCompanyEmployees(companyId),
      req(
        supabase
          .from('attendance_logs')
          .select('*, employees(*)')
          .eq('company_id', companyId)
          .eq('work_date', today)
      ),
      req(
        supabase
          .from('breaks')
          .select('*, employees(*)')
          .eq('company_id', companyId)
          .eq('work_date', today)
          .is('ended_at', null)
      ),
      // `leave_requests` has TWO foreign keys to `employees`
      // (`employee_id` and `decided_by`), so embedding
      // `employees(*)` is ambiguous and PostgREST rejects the
      // whole query — which took down every screen fed by this
      // function (dashboard and attendance alike). Join in
      // memory below instead: same shape, no embed, and nothing
      // depends on constraint names in the deployed database.
      req(
        supabase
          .from('leave_requests')
          .select('*')
          .eq('company_id', companyId)
          .eq('status', 'pending')
          .order('created_at', { ascending: false })
      ),
      req(
        supabase
          .from('contracts')
          .select('*, employees(*)')
          .eq('company_id', companyId)
          .eq('status', 'active')
          .lte('end_date', in90)
          .gte('end_date', today)
      ),
    ]);

  const employeeById = new Map(employees.map((e) => [e.id, e]));
  const pendingLeaves = (
    pendingLeaveRows as LeaveRequest[]
  ).map((leave) => ({
    ...leave,
    employee: employeeById.get(leave.employee_id) ?? null,
  }));

  const unlinked = employees.filter(
    (e) => !e.department || !e.position
  );

  const missedCheckouts = logs.filter(
    (l) => l.check_in_at && !l.check_out_at
  );

  return {
    company,
    employees,
    logs: logs as CompanyTodayData['logs'],
    openBreaks: openBreaks as CompanyTodayData['openBreaks'],
    pendingLeaves: pendingLeaves as CompanyTodayData['pendingLeaves'],
    expiringContracts: contracts as CompanyTodayData['expiringContracts'],
    unlinked,
    missedCheckouts: missedCheckouts as CompanyTodayData['missedCheckouts'],
  };
}


function zonePlusDays(timezone: string, days: number): string {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export async function getMyAttendance(
  limit = 30
): Promise<AttendanceLog[]> {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  return req(
    supabase
      .from('attendance_logs')
      .select('*')
      .eq('employee_id', user.id)
      .order('work_date', { ascending: false })
      .limit(limit)
  );
}

export async function getMyLeaves(): Promise<LeaveRequest[]> {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  return req(
    supabase
      .from('leave_requests')
      .select('*')
      .eq('employee_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50)
  );
}

export async function getCompanyLeaves(
  companyId: string
): Promise<LeaveRequest[]> {
  const supabase = await createServer();
  return req(
    supabase
      .from('leave_requests')
      .select('*')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(2_000)
  );
}

export async function getMyContracts(): Promise<Contract[]> {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  return req(
    supabase
      .from('contracts')
      .select('*')
      .eq('employee_id', user.id)
      .order('start_date', { ascending: false })
      .limit(10)
  );
}

export async function getCompanyContracts(
  companyId: string
): Promise<Contract[]> {
  const supabase = await createServer();
  return req(
    supabase
      .from('contracts')
      .select('*')
      .eq('company_id', companyId)
      .order('start_date', { ascending: false })
      .limit(100)
  );
}

/**
 * A whole year of attendance, for payroll and the reports.
 *
 * Payroll and reports let the manager change the month on screen, so
 * fetching around one month would make every change a round trip.
 * An SMB year is well inside the row limit; the cap is there so a
 * pathological account cannot pull the whole table into a render.
 */
export async function getCompanyAttendanceRange(
  companyId: string,
  from: string,
  to: string
): Promise<AttendanceLog[]> {
  const supabase = await createServer();
  return req(
    supabase
      .from('attendance_logs')
      .select('*')
      .eq('company_id', companyId)
      .gte('work_date', from)
      .lte('work_date', to)
      .order('work_date', { ascending: true })
      .limit(20_000)
  );
}

/** Breaks in a period range, for the F3 average-break aggregate. */
export async function getCompanyBreaksRange(
  companyId: string,
  from: string,
  to: string
): Promise<BreakRow[]> {
  const supabase = await createServer();
  return req(
    supabase
      .from('breaks')
      .select('*')
      .eq('company_id', companyId)
      .gte('work_date', from)
      .lte('work_date', to)
      .order('work_date', { ascending: true })
      .limit(20_000)
  );
}

/** Payslips in a period range, for the payroll screen and reports. */
export async function getCompanyPayslips(
  companyId: string,
  from: string,
  to: string
): Promise<Payslip[]> {
  const supabase = await createServer();
  return req(
    supabase
      .from('payslips')
      .select('*')
      .eq('company_id', companyId)
      .gte('period_month', from)
      .lte('period_month', to)
      .order('period_month', { ascending: false })
      .limit(5_000)
  );
}

export async function getMyPayslips(): Promise<Payslip[]> {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  return req(
    supabase
      .from('payslips')
      .select('*')
      .eq('employee_id', user.id)
      .order('period_month', { ascending: false })
      .limit(12)
  );
}

export async function getBills(companyId: string): Promise<Bill[]> {
  const supabase = await createServer();
  return req(
    supabase
      .from('finance_bills')
      .select('*')
      .eq('company_id', companyId)
      .order('due_date', { ascending: true })
      .limit(100)
  );
}

/**
 * The payroll books for one company: the chart of accounts and every
 * journal entry with its lines. Read-only — the database trigger in
 * 010_accounting.sql is the only writer, so a client cannot invent an
 * entry, and RLS hides all of this from anyone who is not a manager.
 */
type LedgerEntryRow = {
  id: string;
  company_id: string;
  occurred_on: string;
  source: JournalSource;
  source_id: string;
  memo: string;
  journal_lines: { account_code: string; debit: number; credit: number }[] | null;
};

export async function getPayrollLedger(companyId: string): Promise<{
  accounts: Account[];
  journal: JournalEntry[];
}> {
  const supabase = await createServer();
  const [accounts, entries] = await Promise.all([
    req(
      supabase
        .from('accounts')
        .select('*')
        .eq('company_id', companyId)
        .order('code', { ascending: true })
    ),
    req(
      supabase
        .from('journal_entries')
        .select('*, journal_lines(*)')
        .eq('company_id', companyId)
        .order('occurred_on', { ascending: false })
        .limit(1000)
    ),
  ]);

  const journal = (entries as unknown as LedgerEntryRow[]).map((entry) => ({
    id: entry.id,
    company_id: entry.company_id,
    occurred_on: entry.occurred_on,
    source: entry.source,
    source_id: entry.source_id,
    memo: entry.memo,
    lines: [...(entry.journal_lines ?? [])]
      .sort((a, b) => a.account_code.localeCompare(b.account_code))
      .map((line) => ({
        account_code: line.account_code,
        debit: round2(Number(line.debit)),
        credit: round2(Number(line.credit)),
      })),
  }));

  return { accounts: accounts as Account[], journal };
}

export async function getCompanyNotifications(
  companyId: string
): Promise<NotificationRow[]> {
  const supabase = await createServer();
  return req(
    supabase
      .from('notifications')
      .select('*')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(50)
  );
}

/** Notifications addressed to the signed-in employee (or everyone). */
export async function getMyNotifications(): Promise<NotificationRow[]> {
  const supabase = await createServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  return req(
    supabase
      .from('notifications')
      .select('*')
      .or(`employee_id.eq.${user.id},employee_id.is.null`)
      .order('created_at', { ascending: false })
      .limit(50)
  );
}

export async function getCompanyShiftsWithAssignments(
  companyId: string,
  from: string = todayInZone(),
  to?: string
): Promise<{ shifts: Shift[]; assignments: ShiftAssignment[] }> {
  const supabase = await createServer();
  let query = supabase
    .from('shift_assignments')
    .select('*')
    .eq('company_id', companyId)
    .gte('work_date', from)
    .limit(1_000);
  if (to) query = query.lte('work_date', to);
  const [shifts, assignments] = await Promise.all([
    req(supabase.from('shifts').select('*').eq('company_id', companyId)),
    req(query),
  ]);
  return { shifts, assignments };
}

export async function getCompanyAiFlags(
  companyId: string
): Promise<AiFlagRow[]> {
  const supabase = await createServer();
  return req(
    supabase
      .from('ai_flags')
      .select('*')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(200)
  );
}

export async function getCompanyAiSettings(
  companyId: string
): Promise<AiSettingRow[]> {
  const supabase = await createServer();
  return req(
    supabase.from('ai_settings').select('*').eq('company_id', companyId)
  );
}

export async function getCompanyAiAudit(
  companyId: string
): Promise<AiAuditRow[]> {
  const supabase = await createServer();
  return req(
    supabase
      .from('ai_audit_log')
      .select('*')
      .eq('company_id', companyId)
      .order('occurred_at', { ascending: false })
      .limit(50)
  );
}
