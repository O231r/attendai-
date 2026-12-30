import type { DemoRole, DemoState } from './seed';
import { buildDemoSeed, demoId, DEMO_SEED_VERSION } from './seed';
import { parseDemoBackup, serializeDemoBackup } from './backup';
import { toDateInputValue, todayInZone } from '@/lib/dates';
import type {
  AiAuditRow,
  AiFlagRow,
  AiSettingRow,
  Contract,
  Employee,
  Shift,
} from '@/lib/supabase/types';
import {
  aiFeatureEnabled,
  defaultAiSettings,
  reviewAiFlag,
  type AiFeatureCode,
  type AiFlagStatus,
} from '@/lib/ai/rules';
import { trimAuditLog } from '@/lib/ai/audit';
import {
  buildLocationRiskAudit,
  buildLocationRiskFlag,
  f2TargetsFor,
  locationRisk,
} from '@/lib/ai/location-risk';
import {
  payrollAccrual,
  payrollPayment,
  type JournalEntry,
} from '@/lib/accounting/ledger';
import { monthEndOf } from '@/lib/payroll/calculate';
import {
  readNotificationSettings,
  writeNotificationSettings,
  type NotificationSettings,
} from '@/lib/notifications/settings';
import { validateLeaveRequest } from '@/lib/leave/rules';
import { annualLeaveEntitlement } from '@/lib/labor-law';
import {
  assignmentOnDate,
  shiftConflicts,
  shiftCrossesMidnight,
  timeToMinutes,
} from '@/lib/shifts/rules';

/**
 * Demo Mode store (ATTENDAI_SPEC.md Section 6).
 *
 * - Lives entirely in the browser (memory + localStorage).
 * - A cookie (`attendai_demo=<role>`) lets Server Components know the
 *   app is in Demo Mode so they render demo data instead of querying
 *   Supabase.
 * - Cleared on real login so demo keys never collide with real UUIDs
 *   (Section 8, bug #7).
 * - Used automatically when Supabase is unreachable/paused (bug #11).
 */

const STORAGE_KEY = 'attendai.demo.v1';
/** Exported so cross-tab sync (the `storage` listener in the
 *  demo context) can recognise writes from other tabs. */
export const DEMO_STORAGE_KEY = STORAGE_KEY;
const SAVED_AT_KEY = 'attendai.demo.savedAt';
const COOKIE_NAME = 'attendai_demo';
// Local Mode is the product, not a 24-hour demo: keep the cookie for
// a year so the server keeps rendering the local workspace.
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

let memory: DemoState | null = null;

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Reads the demo state.
 *
 * Deliberately re-parses localStorage instead of trusting the
 * module-level `memory` cache: the bundler can emit this module
 * into more than one chunk (context vs. card), and each copy
 * would keep its own `memory`. A stale cache made `setDemo()`
 * receive the very same object reference, so React bailed out of
 * the re-render and the UI silently ignored changes (a check-in
 * showed "Checked in" while the button stayed "Check in").
 * Returning a fresh object each call also guarantees a new
 * reference for React.
 */
/** True when stored demo data predates the current seed. */
export function isStaleDemoState(
  state: Pick<DemoState, 'seed_version'> | null | undefined
): boolean {
  return !state || state.seed_version !== DEMO_SEED_VERSION;
}

export function getDemoState(): DemoState | null {
  const s = storage();
  if (s) {
    try {
      const raw = s.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DemoState;
        if (isStaleDemoState(parsed)) {
          // The browser is holding demo data from before a seed
          // change. Rebuild it rather than show a demo that looks
          // broken — payroll, for instance, needs a month of
          // attendance that an older seed never generated.
          const role: DemoRole =
            parsed.profile?.role === 'employee' ? 'employee' : 'manager';
          const fresh = buildDemoSeed(role);
          persist(fresh);
          return fresh;
        }
        const normalized = normalizeDemoState(parsed);
        return normalized;
      }
    } catch {
      // fall through to the in-memory copy
    }
  }
  return memory;
}

/**
 * Fill fields added after a browser first saved its local database.
 * This is deliberately a migration, not a seed bump: bumping the
 * version rebuilds the whole sample company and would silently throw
 * away the user's edits.
 */
function normalizeDemoState(state: DemoState): DemoState {
  const employees = state.employees.map((employee) => ({
    ...employee,
    whatsapp_opt_out: employee.whatsapp_opt_out ?? false,
  }));
  const company = {
    ...state.company,
    settings: writeNotificationSettings(
      state.company,
      readNotificationSettings(state.company)
    ),
  };
  const notifications = state.notifications.map((notification) => ({
    ...notification,
    kind: notification.kind ?? 'system',
    dedupe_key: notification.dedupe_key ?? null,
    delivery_error: notification.delivery_error ?? null,
  }));
  const profile =
    employees.find((employee) => employee.id === state.profile.id) ??
    state.profile;
  return {
    ...state,
    company,
    employees,
    profile: {
      ...profile,
      whatsapp_opt_out: profile.whatsapp_opt_out ?? false,
    },
    notifications,
    // AI shared tables: browsers that saved a local database before
    // the AI features get them backfilled here — additive, so the
    // user's data survives (no seed bump).
    ai_flags: Array.isArray(state.ai_flags) ? state.ai_flags : [],
    ai_audit_log: Array.isArray(state.ai_audit_log)
      ? state.ai_audit_log
      : [],
    ai_settings:
      Array.isArray(state.ai_settings) && state.ai_settings.length > 0
        ? state.ai_settings
        : defaultAiSettings(state.company.id),
  };
}

function persist(state: DemoState): void {
  memory = state;
  const s = storage();
  if (!s) return;
  s.setItem(STORAGE_KEY, JSON.stringify(state));
  s.setItem(SAVED_AT_KEY, new Date().toISOString());
}

/** When the browser last wrote the local database. */
export function getDemoSavedAt(): string | null {
  try {
    return storage()?.getItem(SAVED_AT_KEY) ?? null;
  } catch {
    return null;
  }
}

/** Approximate size of the saved state, for the Settings card. */
export function getDemoStorageBytes(): number {
  try {
    const raw = storage()?.getItem(STORAGE_KEY);
    return raw ? new TextEncoder().encode(raw).length : 0;
  } catch {
    return 0;
  }
}

export function setDemoCookie(role: DemoRole): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${COOKIE_NAME}=${role}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax`;
}

export function clearDemoCookie(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${COOKIE_NAME}=; path=/; max-age=0`;
}

export function getDemoCookie(): DemoRole | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(
    new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`)
  );
  return match ? (match[1] as DemoRole) : null;
}

/**
 * Opens Local Mode. Existing data is resumed, not rebuilt — that is
 * the whole point of a local database. `reset` is the explicit
 * "restore the sample company" action.
 *
 * Switching workspace keeps every table intact and only changes
 * which employee is "you".
 */
export function enterDemo(
  role: DemoRole,
  options: { reset?: boolean } = {}
): DemoState {
  const existing = getDemoState();
  if (!options.reset && existing && !isStaleDemoState(existing)) {
    return switchDemoRole(existing, role);
  }
  const state = buildDemoSeed(role);
  persist(state);
  setDemoCookie(role);
  return state;
}

function switchDemoRole(state: DemoState, role: DemoRole): DemoState {
  const next = structuredClone(state);

  if (role === 'employee') {
    const remembered = next.local_employee_id;
    const profile =
      next.employees.find(
        (e) => e.id === remembered && e.status === 'active'
      ) ??
      next.employees.find(
        (e) => e.role === 'employee' && e.status === 'active'
      ) ??
      next.employees.find((e) => e.role === 'employee');
    if (!profile) throw new Error('local_employee_missing');
    next.profile = profile;
    next.local_employee_id = profile.id;
  } else {
    if (next.profile.role === 'employee') {
      next.local_employee_id = next.profile.id;
    }
    const profile =
      next.employees.find((e) => e.role === 'owner') ??
      next.employees.find((e) => e.role === 'manager') ??
      next.employees.find((e) => e.status === 'active');
    if (!profile) throw new Error('local_manager_missing');
    next.profile = profile;
  }

  next.role = role;
  next.session = {
    user: {
      id: next.profile.id,
      email: next.profile.email ?? 'local@example.attendai',
    },
  };
  persist(next);
  setDemoCookie(role);
  return next;
}

/** Full teardown — used by a real login after Local Mode. */
export function exitDemo(): void {
  memory = null;
  try {
    storage()?.removeItem(STORAGE_KEY);
    storage()?.removeItem(SAVED_AT_KEY);
  } catch {
    // ignore
  }
  clearDemoCookie();
}

/**
 * Leaves the local workspace but keeps the browser database.
 * Used by "Exit local mode" and by Log out: leaving is not
 * deleting. Only Reset (or a real cloud login) replaces data.
 */
export function leaveDemo(): void {
  memory = null;
  clearDemoCookie();
}

/** Serialize everything for a downloadable backup. */
export function exportDemoState(): string {
  const state = getDemoState();
  if (!state) throw new Error('DEMO_NOT_ACTIVE');
  return serializeDemoBackup(state);
}

/**
 * Validates before writing, so a bad file leaves the current local
 * database untouched. The caller reloads so the server reads the
 * restored role cookie.
 */
export function importDemoState(raw: string): DemoState {
  // Normalise before writing: a backup saved by an older build has no
  // AI tables, and the in-memory copy must match what a reload reads
  // back out of localStorage.
  const state = normalizeDemoState(parseDemoBackup(raw));
  persist(state);
  setDemoCookie(state.role);
  return state;
}

/** Alias used by the auth flow: logging in for real always clears demo. */
export const clearDemoState = exitDemo;

export function updateDemo(
  fn: (state: DemoState) => DemoState
): DemoState {
  const current = getDemoState();
  if (!current) throw new Error('DEMO_NOT_ACTIVE');
  const next = fn(structuredClone(current));
  persist(next);
  return next;
}

// ---------------------------------------------------------------------------
// Local notifications (the same event names Live Mode uses)
// ---------------------------------------------------------------------------

export interface LocalNotificationInput {
  employeeId: string | null;
  kind: string;
  title: string;
  body: string;
  dedupeKey?: string | null;
}

function addLocalNotification(
  state: DemoState,
  input: LocalNotificationInput
): DemoState {
  if (
    input.dedupeKey &&
    state.notifications.some(
      (notification) => notification.dedupe_key === input.dedupeKey
    )
  ) {
    return state;
  }
  state.notifications = [
    ...state.notifications,
    {
      id: demoId(),
      company_id: state.company.id,
      employee_id: input.employeeId,
      channel: 'in_app',
      kind: input.kind,
      title: input.title,
      body: input.body,
      dedupe_key: input.dedupeKey ?? null,
      delivery_error: null,
      read_at: null,
      sent_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    },
  ];
  return state;
}

function notifyLocalManagers(
  state: DemoState,
  input: Omit<LocalNotificationInput, 'employeeId'>
): DemoState {
  const managers = state.employees.filter(
    (employee) =>
      (employee.role === 'owner' || employee.role === 'manager') &&
      employee.status === 'active'
  );
  for (const manager of managers) {
    addLocalNotification(state, {
      ...input,
      employeeId: manager.id,
      dedupeKey: input.dedupeKey
        ? `${input.dedupeKey}:${manager.id}`
        : null,
    });
  }
  return state;
}

function notifyLocalEmployee(
  state: DemoState,
  employeeId: string,
  input: Omit<LocalNotificationInput, 'employeeId'>
): DemoState {
  return addLocalNotification(state, {
    ...input,
    employeeId,
    dedupeKey: input.dedupeKey
      ? `${input.dedupeKey}:${employeeId}`
      : null,
  });
}

// ---------------------------------------------------------------------------
// Demo write actions (local-only — never touch Supabase, Section 6)
// ---------------------------------------------------------------------------

/**
 * F2 — score the position a check-in claims and queue it for a human
 * when the numbers do not add up. This never rejects a check-in and
 * never edits the log: a low score stays silent, anything above it
 * becomes an `ai_flags` row a manager reviews (spec §0.1.1), and every
 * scoring pass is audited (§0.1.5).
 */
function flagLocationRisk(
  state: DemoState,
  log: DemoState['attendance'][number],
  branchId: string | null,
  mockLocation: boolean | null
): void {
  if (!log.check_in_at) return;
  if (!aiFeatureEnabled(state.ai_settings, 'F2')) return;

  const branch =
    (branchId ? state.branches.find((b) => b.id === branchId) : null) ??
    state.branches[0] ??
    null;

  const history = state.attendance
    .filter(
      (a) =>
        a.employee_id === log.employee_id &&
        a.work_date !== log.work_date &&
        a.check_in_at
    )
    .sort((a, b) => b.work_date.localeCompare(a.work_date));

  const risk = locationRisk(
    {
      current: {
        lat: Number(log.lat ?? 0),
        lng: Number(log.lng ?? 0),
        accuracy_m: Number(log.accuracy_m ?? 0),
        at: log.check_in_at,
        distance_m: Number(log.distance_m ?? 0),
        mock_location: mockLocation,
      },
      geofence: branch
        ? {
            lat: Number(branch.lat),
            lng: Number(branch.lng),
            radius_m: Number(branch.radius_m),
          }
        : null,
      previous: history[0] ?? null,
      history,
    },
    f2TargetsFor(state.ai_settings)
  );

  state.ai_audit_log = trimAuditLog([
    buildLocationRiskAudit({
      id: demoId(),
      companyId: state.company.id,
      employeeId: log.employee_id,
      role: state.role,
      risk,
      log,
    }),
    ...state.ai_audit_log,
  ]);

  if (risk.level === 'low') return;

  state.ai_flags = [
    buildLocationRiskFlag({
      id: demoId(),
      companyId: state.company.id,
      employeeId: log.employee_id,
      risk,
      log,
    }),
    ...state.ai_flags,
  ];

  if (risk.level === 'high' && state.role === 'employee') {
    // The employee sees the review state on their own home screen; the
    // manager's queue is the flag itself.
    notifyLocalEmployee(state, log.employee_id, {
      kind: 'attendance',
      title: 'Check-in pending verification',
      body: `Your check-in for ${log.work_date} needs a quick look from your manager. Nothing was changed.`,
      dedupeKey: `location-risk:${log.id}`,
    });
  }
}

export function demoCheckIn(entry: {
  lat: number;
  lng: number;
  accuracy_m: number;
  distance_m: number;
  method: 'gps' | 'qr' | 'biometric' | 'manual';
  branch_id?: string | null;
  /** Only a native wrapper can know this; a browser cannot (see F2). */
  mock_location?: boolean | null;
}): DemoState {
  return updateDemo((state) => {
    const today = todayInZone();
    const existing = state.attendance.find(
      (a) => a.employee_id === state.profile.id && a.work_date === today
    );
    if (existing?.check_in_at) {
      throw new Error('already_checked_in');
    }
    const log = {
      id: demoId(),
      company_id: state.company.id,
      employee_id: state.profile.id,
      work_date: today,
      check_in_at: new Date().toISOString(),
      check_out_at: null,
      method: entry.method,
      lat: entry.lat,
      lng: entry.lng,
      accuracy_m: entry.accuracy_m,
      distance_m: entry.distance_m,
      status: 'present' as const,
      late_minutes: 0,
      worked_minutes: 0,
      notes: null,
    };
    state.attendance = [...state.attendance, log];
    flagLocationRisk(
      state,
      log,
      entry.branch_id ?? null,
      entry.mock_location ?? null
    );
    return state;
  });
}

export function demoCheckOut(): DemoState {
  return updateDemo((state) => {
    const today = todayInZone();
    const log = state.attendance.find(
      (a) => a.employee_id === state.profile.id && a.work_date === today
    );
    if (!log?.check_in_at) throw new Error('not_checked_in');
    if (log.check_out_at) throw new Error('already_checked_out');
    const worked = Math.max(
      1,
      Math.round(
        (Date.now() - new Date(log.check_in_at).getTime()) / 60000
      )
    );
    state.attendance = state.attendance.map((a) =>
      a.id === log.id
        ? {
            ...a,
            check_out_at: new Date().toISOString(),
            worked_minutes: worked,
          }
        : a
    );
    return state;
  });
}

export function demoStartBreak(): DemoState {
  return updateDemo((state) => {
    const today = todayInZone();
    const existing = state.breaks.find(
      (b) => b.employee_id === state.profile.id && b.work_date === today
    );
    if (existing) throw new Error('break_exists');
    state.breaks = [
      ...state.breaks,
      {
        id: demoId(),
        company_id: state.company.id,
        employee_id: state.profile.id,
        work_date: today,
        started_at: new Date().toISOString(),
        ended_at: null,
      },
    ];
    return state;
  });
}

export function demoEndBreak(): DemoState {
  return updateDemo((state) => {
    const today = todayInZone();
    const open = state.breaks.find(
      (b) =>
        b.employee_id === state.profile.id &&
        b.work_date === today &&
        b.ended_at === null
    );
    if (!open) throw new Error('no_open_break');
    const minutes = Math.max(
      1,
      Math.round((Date.now() - new Date(open.started_at).getTime()) / 60000)
    );
    const excess = Math.max(0, minutes - 60);
    state.breaks = state.breaks.map((b) =>
      b.id === open.id
        ? {
            ...b,
            ended_at: new Date().toISOString(),
            // Excess minutes are flagged for the manager (FR-3.2)
            // (stored on the row via a JSON-safe note field is not in the
            // schema; managers derive it from start/end timestamps)
          }
        : b
    );
    if (excess > 0) {
      notifyLocalManagers(state, {
        kind: 'break_over',
        title: 'Break exceeded 60 minutes',
        body: `${state.profile.full_name ?? 'An employee'} ran a break ${
          excess
        } minutes over the 60-minute limit.`,
        dedupeKey: `break-over:${open.id}`,
      });
    }
    return state;
  });
}

export function demoRequestLeave(request: {
  type: string;
  start_date: string;
  end_date: string;
  days: number;
  reason: string | null;
}): DemoState {
  return updateDemo((state) => {
    const validation = validateLeaveRequest({
      employeeId: state.profile.id,
      type: request.type as never,
      startDate: request.start_date,
      endDate: request.end_date,
      days: request.days,
      balance:
        request.type === 'annual'
          ? (state.profile.leave_balance ??
            annualLeaveEntitlement(state.profile.hire_date, todayInZone()))
          : state.profile.leave_balance,
      leaves: state.leaves,
    });
    if (!validation.ok) {
      throw new Error(validation.problems[0]);
    }

    const leaveId = demoId();
    state.leaves = [
      ...state.leaves,
      {
        id: leaveId,
        company_id: state.company.id,
        employee_id: state.profile.id,
        type: request.type as never,
        start_date: request.start_date,
        end_date: request.end_date,
        days: request.days,
        reason: request.reason,
        attachment_url: null,
        status: 'pending',
        decided_by: null,
        decided_at: null,
        decision_note: null,
        created_at: new Date().toISOString(),
      },
    ];
    notifyLocalManagers(state, {
      kind: 'leave_request',
      title: 'Leave request pending',
      body: `${state.profile.full_name ?? 'An employee'} requested ${
        request.days
      } day(s) of ${request.type} leave.`,
      dedupeKey: `leave-request:${leaveId}`,
    });
    return state;
  });
}

export function demoDecideLeave(
  id: string,
  approve: boolean,
  note: string | null
): DemoState {
  return updateDemo((state) => {
    const leave = state.leaves.find((candidate) => candidate.id === id);
    if (!leave) throw new Error('leave_not_pending');
    if (leave.status !== 'pending') throw new Error('leave_not_pending');

    const target = state.employees.find(
      (employee) => employee.id === leave.employee_id
    );
    if (!target) throw new Error('employee_missing');

    if (
      approve &&
      leave.type === 'annual' &&
      (target.leave_balance ?? 0) < leave.days
    ) {
      throw new Error('insufficient_balance');
    }

    if (approve && leave.type === 'annual') {
      const nextBalance = Math.max(0, (target.leave_balance ?? 0) - leave.days);
      state.employees = state.employees.map((employee) =>
        employee.id === target.id
          ? { ...employee, leave_balance: nextBalance }
          : employee
      );
      if (state.profile.id === target.id) {
        state.profile = { ...state.profile, leave_balance: nextBalance };
      }
    }

    state.leaves = state.leaves.map((candidate) =>
      candidate.id === id
        ? {
            ...candidate,
            status: approve ? ('approved' as const) : ('rejected' as const),
            decided_by: state.profile.id,
            decided_at: new Date().toISOString(),
            decision_note: note,
          }
        : candidate
    );

    notifyLocalEmployee(state, target.id, {
      kind: 'leave_decision',
      title: approve ? 'Leave approved' : 'Leave rejected',
      body: `${leave.start_date} – ${leave.end_date}${
        note ? `: ${note}` : ''
      }`,
      dedupeKey: `leave-decision:${leave.id}`,
    });

    return state;
  });
}

export function demoAddBill(bill: {
  title: string;
  category: string | null;
  amount: number;
  due_date: string | null;
}): DemoState {
  return updateDemo((state) => {
    state.bills = [
      ...state.bills,
      {
        id: demoId(),
        company_id: state.company.id,
        title: bill.title,
        category: bill.category,
        amount: bill.amount,
        due_date: bill.due_date,
        status: 'unpaid',
        paid_at: null,
      },
    ];
    return state;
  });
}

export function demoPayBill(id: string): DemoState {
  return updateDemo((state) => {
    state.bills = state.bills.map((b) =>
      b.id === id
        ? { ...b, status: 'paid' as const, paid_at: new Date().toISOString() }
        : b
    );
    return state;
  });
}

export function demoAddEmployee(employee: {
  full_name: string;
  full_name_ar?: string | null;
  email: string;
  phone?: string | null;
  department: string | null;
  position: string | null;
  role: 'owner' | 'manager' | 'employee';
  nationality?: string | null;
  national_id_iqama?: string | null;
  hire_date?: string | null;
  status?: 'active' | 'inactive' | 'terminated';
  leave_balance?: number | null;
  base_salary?: number | null;
  housing_allowance?: number | null;
  transport_allowance?: number | null;
  other_allowance?: number | null;
}): DemoState {
  return updateDemo((state) => {
    state.employees = [
      ...state.employees,
      {
        id: demoId(),
        company_id: state.company.id,
        full_name: employee.full_name,
        full_name_ar: employee.full_name_ar ?? null,
        email: employee.email,
        phone: employee.phone ?? null,
        role: employee.role,
        department: employee.department,
        position: employee.position,
        nationality: employee.nationality ?? 'Saudi',
        national_id_iqama: employee.national_id_iqama ?? null,
        hire_date:
          employee.hire_date ?? new Date().toISOString().slice(0, 10),
        status: employee.status ?? 'active',
        leave_balance: employee.leave_balance ?? 21,
        base_salary: employee.base_salary ?? null,
        housing_allowance: employee.housing_allowance ?? 0,
        transport_allowance: employee.transport_allowance ?? 0,
        other_allowance: employee.other_allowance ?? 0,
        manager_id: state.profile.id,
        avatar_url: null,
        whatsapp_opt_out: false,
        created_at: new Date().toISOString(),
      },
    ];
    return state;
  });
}

// ---------------------------------------------------------------------------
// Managing employees (access & status, FR-1.4 / FR-7.1)
// ---------------------------------------------------------------------------

export type { DemoRole };

/**
 * Changes an employee's editable fields.
 *
 * `company_id` and `id` are deliberately NOT in the patch: moving
 * an employee to another company is a tenant-isolation breach, and
 * the database guards it with a trigger for the same reason.
 */
export function demoUpdateEmployee(
  id: string,
  patch: Partial<
    Pick<
      Employee,
      | 'full_name'
      | 'full_name_ar'
      | 'email'
      | 'phone'
      | 'department'
      | 'position'
      | 'role'
      | 'nationality'
      | 'national_id_iqama'
      | 'hire_date'
      | 'status'
      | 'leave_balance'
      | 'base_salary'
      | 'housing_allowance'
      | 'transport_allowance'
      | 'other_allowance'
      | 'avatar_url'
    >
  >
): DemoState {
  return updateDemo((state) => {
    state.employees = state.employees.map((e) =>
      e.id === id ? { ...e, ...patch } : e
    );
    // Keep the signed-in row in sync — a manager editing their own
    // profile here must not see the old name after a refresh.
    if (state.profile.id === id) {
      state.profile = { ...state.profile, ...patch };
    }
    return state;
  });
}

// ---------------------------------------------------------------------------
// Contracts (FR-8.1)
// ---------------------------------------------------------------------------

export function demoAddContract(contract: {
  employee_id: string;
  type: 'fixed' | 'indefinite';
  start_date: string;
  end_date: string | null;
  probation_days: number | null;
  document_url?: string | null;
  status: Contract['status'];
}): DemoState {
  return updateDemo((state) => {
    state.contracts = [
      ...state.contracts,
      {
        id: demoId(),
        company_id: state.company.id,
        employee_id: contract.employee_id,
        type: contract.type,
        start_date: contract.start_date,
        end_date: contract.end_date,
        probation_days: contract.probation_days,
        document_url: contract.document_url ?? null,
        status: contract.status,
        renewal_notified_at: null,
      },
    ];
    return state;
  });
}

/**
 * Editing a contract.
 *
 * `company_id` and `employee_id` are deliberately not patchable
 * here: reassigning a contract to another person or another
 * tenant is not an edit, and the database refuses it.
 */
export function demoUpdateContract(
  id: string,
  patch: Partial<
    Pick<
      Contract,
      | 'type'
      | 'start_date'
      | 'end_date'
      | 'probation_days'
      | 'document_url'
      | 'status'
    >
  >
): DemoState {
  return updateDemo((state) => {
    state.contracts = state.contracts.map((c) =>
      c.id === id ? { ...c, ...patch } : c
    );
    return state;
  });
}

/**
 * Posts the ledger entry for a payslip that just moved to approved or
 * paid. One entry per payslip per event, so re-running a month cannot
 * bill the company twice.
 */
function postPayrollEvent(
  state: DemoState,
  payslip: DemoState['payslips'][number],
  source: 'payroll_accrual' | 'payroll_payment'
): void {
  if (
    state.journal.some(
      (entry) => entry.source === source && entry.source_id === payslip.id
    )
  ) {
    return;
  }
  const options = {
    id: demoId(),
    employeeName:
      state.employees.find((e) => e.id === payslip.employee_id)?.full_name ??
      'Employee',
    // Same dates the Live Mode trigger uses: the cost belongs to the
    // month it was earned, the cash to the day it actually left.
    occurredOn:
      source === 'payroll_accrual'
        ? monthEndOf(payslip.period_month)
        : toDateInputValue(new Date(payslip.paid_at ?? new Date())),
  };
  const entry: JournalEntry =
    source === 'payroll_accrual'
      ? payrollAccrual(payslip, options)
      : payrollPayment(payslip, options);
  state.journal = [...state.journal, entry];
}

/**
 * Saves a generated draft for one month.
 *
 * Approved and paid rows are never touched: a re-run may refresh a
 * draft because attendance changed, but an amount that has been
 * signed off must survive a recompute. Drafts for employees who are
 * no longer in the run are removed so the month's total does not
 * include someone twice.
 */
export function demoGeneratePayroll(
  periodMonth: string,
  rows: Array<{
    employee_id: string;
    base: number;
    allowances: number;
    overtime: number;
    deductions: number;
    gosi_employee: number;
    net: number;
    present_days: number;
    absent_days: number;
    unpaid_leave_days: number;
    overtime_hours: number;
  }>
): DemoState {
  return updateDemo((state) => {
    const kept = state.payslips.filter(
      (p) =>
        p.period_month !== periodMonth ||
        p.status === 'approved' ||
        p.status === 'paid'
    );
    const locked = new Set(
      kept
        .filter((p) => p.period_month === periodMonth)
        .map((p) => p.employee_id)
    );
    const existingDrafts = new Map(
      state.payslips
        .filter((p) => p.period_month === periodMonth && p.status === 'draft')
        .map((p) => [p.employee_id, p])
    );

    const next = rows
      .filter((r) => !locked.has(r.employee_id))
      .map((r) => {
        const draft = existingDrafts.get(r.employee_id);
        return {
          id: draft?.id ?? demoId(),
          company_id: state.company.id,
          employee_id: r.employee_id,
          period_month: periodMonth,
          base: r.base,
          allowances: r.allowances,
          overtime: r.overtime,
          deductions: r.deductions,
          gosi_employee: r.gosi_employee,
          net: r.net,
          present_days: r.present_days,
          absent_days: r.absent_days,
          unpaid_leave_days: r.unpaid_leave_days,
          overtime_hours: r.overtime_hours,
          status: 'draft' as const,
          paid_at: null,
        };
      });

    state.payslips = [...kept, ...next];
    return state;
  });
}

/** Approve or pay one payslip, only in the forward direction. */
export function demoSetPayslipStatus(
  id: string,
  status: 'approved' | 'paid'
): DemoState {
  return updateDemo((state) => {
    state.payslips = state.payslips.map((p) => {
      if (p.id !== id) return p;
      if (status === 'approved' && p.status !== 'draft') {
        throw new Error('invalid_transition');
      }
      if (status === 'paid' && p.status !== 'approved') {
        throw new Error('invalid_transition');
      }
      return {
        ...p,
        status,
        paid_at: status === 'paid' ? new Date().toISOString() : p.paid_at,
      };
    });
    if (status === 'approved') {
      const approved = state.payslips.find((p) => p.id === id);
      if (approved) postPayrollEvent(state, approved, 'payroll_accrual');
    }
    if (status === 'paid') {
      const paid = state.payslips.find((p) => p.id === id);
      if (paid) {
        postPayrollEvent(state, paid, 'payroll_payment');
        notifyLocalEmployee(state, paid.employee_id, {
          kind: 'payslip_ready',
          title: 'Payslip paid',
          body: `Your payslip for ${paid.period_month.slice(0, 7)} is ready.`,
          dedupeKey: `payslip-paid:${paid.id}`,
        });
      }
    }
    return state;
  });
}

export function demoApprovePayroll(periodMonth: string): DemoState {
  return updateDemo((state) => {
    state.payslips = state.payslips.map((p) =>
      p.period_month === periodMonth && p.status === 'draft'
        ? { ...p, status: 'approved' as const }
        : p
    );
    for (const payslip of state.payslips) {
      if (payslip.period_month === periodMonth && payslip.status === 'approved') {
        postPayrollEvent(state, payslip, 'payroll_accrual');
      }
    }
    return state;
  });
}

export function demoPayPayroll(periodMonth: string): DemoState {
  return updateDemo((state) => {
    const paidIds: string[] = [];
    state.payslips = state.payslips.map((p) => {
      if (p.period_month === periodMonth && p.status === 'approved') {
        paidIds.push(p.id);
        return {
          ...p,
          status: 'paid' as const,
          paid_at: new Date().toISOString(),
        };
      }
      return p;
    });
    for (const paidId of paidIds) {
      const paid = state.payslips.find((p) => p.id === paidId);
      if (!paid) continue;
      postPayrollEvent(state, paid, 'payroll_payment');
      notifyLocalEmployee(state, paid.employee_id, {
        kind: 'payslip_ready',
        title: 'Payslip paid',
        body: `Your payslip for ${paid.period_month.slice(0, 7)} is ready.`,
        dedupeKey: `payslip-paid:${paid.id}`,
      });
    }
    return state;
  });
}

/**
 * Removal guards shared by local termination and deletion —
 * the same rules the Live Mode server actions enforce:
 * nobody removes their own account here, only an owner may
 * remove the owner, and the last active owner stays.
 */
function assertLocalCanRemove(
  state: DemoState,
  target: Employee,
  kind: 'terminate' | 'delete'
): void {
  if (target.id === state.profile.id) {
    throw new Error(
      kind === 'delete' ? 'cannot_delete_self' : 'cannot_terminate_self'
    );
  }
  if (target.role === 'owner') {
    if (state.profile.role !== 'owner') {
      throw new Error('owner_protected');
    }
    const activeOwners = state.employees.filter(
      (e) => e.role === 'owner' && e.status === 'active'
    ).length;
    if (activeOwners <= 1) throw new Error('last_owner_protected');
  }
}

/** Soft removal: status becomes `terminated`; history survives. */
export function demoTerminateEmployee(id: string): DemoState {
  return updateDemo((state) => {
    const target = state.employees.find((e) => e.id === id);
    if (!target) throw new Error('employee_missing');
    assertLocalCanRemove(state, target, 'terminate');
    state.employees = state.employees.map((e) =>
      e.id === id ? { ...e, status: 'terminated' as const } : e
    );
    return state;
  });
}

/**
 * Hard removal from the local company, with every referencing
 * row cleaned up — contracts, payslips, breaks, assignments
 * and notifications included, not just attendance and leave.
 * Leave decisions the person made are detached, not deleted.
 */
export function demoRemoveEmployee(id: string): DemoState {
  return updateDemo((state) => {
    const target = state.employees.find((e) => e.id === id);
    if (!target) throw new Error('employee_missing');
    assertLocalCanRemove(state, target, 'delete');
    state.employees = state.employees
      .filter((e) => e.id !== id)
      .map((e) => (e.manager_id === id ? { ...e, manager_id: null } : e));
    state.attendance = state.attendance.filter(
      (a) => a.employee_id !== id
    );
    state.breaks = state.breaks.filter((b) => b.employee_id !== id);
    state.leaves = state.leaves
      .filter((l) => l.employee_id !== id)
      .map((l) =>
        l.decided_by === id ? { ...l, decided_by: null } : l
      );
    state.contracts = state.contracts.filter(
      (c) => c.employee_id !== id
    );
    state.payslips = state.payslips.filter(
      (p) => p.employee_id !== id
    );
    state.assignments = state.assignments.filter(
      (a) => a.employee_id !== id
    );
    state.notifications = state.notifications.filter(
      (n) => n.employee_id !== id
    );
    if (state.local_employee_id === id) {
      state.local_employee_id = null;
    }
    return state;
  });
}

// ---------------------------------------------------------------------------
// Profile media (Demo Mode keeps images in the store as data URLs)
// ---------------------------------------------------------------------------

/** Sets the demo user's own profile picture. */
export function demoSetAvatar(dataUrl: string | null): DemoState {
  return updateDemo((state) => {
    state.profile = { ...state.profile, avatar_url: dataUrl };
    state.employees = state.employees.map((e) =>
      e.id === state.profile.id ? { ...e, avatar_url: dataUrl } : e
    );
    return state;
  });
}

/** Sets the photo on any employee's row (a manager doing it). */
export function demoSetEmployeeAvatar(
  employeeId: string,
  dataUrl: string | null
): DemoState {
  return updateDemo((state) => {
    state.employees = state.employees.map((e) =>
      e.id === employeeId ? { ...e, avatar_url: dataUrl } : e
    );
    if (state.profile.id === employeeId) {
      state.profile = { ...state.profile, avatar_url: dataUrl };
    }
    return state;
  });
}

/**
 * Edits the company profile shown in Settings (name, Arabic
 * name, commercial register). Manager/owner only — the same
 * rule Live Mode enforces in `updateCompany` + RLS.
 */
export function demoUpdateCompany(patch: {
  name: string;
  name_ar: string | null;
  cr_number: string | null;
  gps_accuracy_threshold_m?: number | null;
}): DemoState {
  return updateDemo((state) => {
    if (state.profile.role !== 'owner' && state.profile.role !== 'manager') {
      throw new Error('forbidden');
    }
    state.company = {
      ...state.company,
      name: patch.name.trim(),
      name_ar: patch.name_ar?.trim() ? patch.name_ar.trim() : null,
      cr_number: patch.cr_number?.trim() ? patch.cr_number.trim() : null,
    };
    if (patch.gps_accuracy_threshold_m != null) {
      const raw = state.company.settings;
      const settings: Record<string, unknown> =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? { ...(raw as Record<string, unknown>) }
          : {};
      settings.gps_accuracy_threshold_m = patch.gps_accuracy_threshold_m;
      state.company = {
        ...state.company,
        settings: settings as typeof state.company.settings,
      };
    }
    return state;
  });
}

/** Sets the company logo. Owner/manager only (UI enforces). */
export function demoSetCompanyLogo(dataUrl: string | null): DemoState {
  return updateDemo((state) => {
    state.company = { ...state.company, logo_url: dataUrl };
    return state;
  });
}

/** Replaces local data with the pristine sample company. */
export function resetDemo(): DemoState {
  const current = getDemoState();
  return enterDemo(current?.role ?? 'employee', { reset: true });
}

/**
 * Edits a branch's name, position and radius. `qr_secret` is
 * deliberately kept so printed branch QR codes survive a move.
 */
export function demoUpdateBranch(
  id: string,
  patch: { name: string; lat: number; lng: number; radius_m: number }
): DemoState {
  return updateDemo((state) => {
    if (!state.branches.some((b) => b.id === id)) {
      throw new Error('branch_missing');
    }
    state.branches = state.branches.map((b) =>
      b.id === id
        ? {
            ...b,
            name: patch.name.trim(),
            lat: patch.lat,
            lng: patch.lng,
            radius_m: patch.radius_m,
          }
        : b
    );
    return state;
  });
}

export function demoAddBranch(branch: {
  name: string;
  lat: number;
  lng: number;
  radius_m: number;
}): DemoState {
  return updateDemo((state) => {
    state.branches = [
      ...state.branches,
      {
        id: demoId(),
        company_id: state.company.id,
        name: branch.name,
        lat: branch.lat,
        lng: branch.lng,
        radius_m: branch.radius_m,
        qr_secret: 'demoqr' + Math.random().toString(36).slice(2, 18),
      },
    ];
    return state;
  });
}

export function demoMarkNotificationRead(id: string): DemoState {
  return updateDemo((state) => {
    state.notifications = state.notifications.map((n) =>
      n.id === id ? { ...n, read_at: new Date().toISOString() } : n
    );
    return state;
  });
}

export function demoMarkAllNotificationsRead(): DemoState {
  return updateDemo((state) => {
    const now = new Date().toISOString();
    state.notifications = state.notifications.map((notification) =>
      notification.read_at === null
        ? { ...notification, read_at: now }
        : notification
    );
    return state;
  });
}

// ---------------------------------------------------------------------------
// Shift templates and the weekly planner (FR-4.1–4.3)
// ---------------------------------------------------------------------------

export function demoAddShift(input: {
  name: string;
  start_time: string;
  end_time: string;
  grace_minutes: number;
}): DemoState {
  return updateDemo((state) => {
    const name = input.name.trim();
    if (!name) throw new Error('invalid_shift_name');
    if (
      !/^\d{2}:\d{2}/.test(input.start_time) ||
      !/^\d{2}:\d{2}/.test(input.end_time) ||
      timeToMinutes(input.start_time) === timeToMinutes(input.end_time)
    ) {
      throw new Error('invalid_shift_time');
    }
    const shift: Shift = {
      id: demoId(),
      company_id: state.company.id,
      name,
      start_time: input.start_time.length === 5 ? `${input.start_time}:00` : input.start_time,
      end_time: input.end_time.length === 5 ? `${input.end_time}:00` : input.end_time,
      grace_minutes: Math.max(0, Math.min(120, input.grace_minutes)),
      crosses_midnight: shiftCrossesMidnight(input.start_time, input.end_time),
    };
    state.shifts = [...state.shifts, shift];
    return state;
  });
}

export function demoDeleteShift(id: string): DemoState {
  return updateDemo((state) => {
    if (state.assignments.some((assignment) => assignment.shift_id === id)) {
      throw new Error('shift_in_use');
    }
    state.shifts = state.shifts.filter((shift) => shift.id !== id);
    return state;
  });
}

export function demoAssignShift(input: {
  employee_id: string;
  shift_id: string;
  branch_id: string | null;
  work_date: string;
  assignment_id?: string | null;
}): DemoState {
  return updateDemo((state) => {
    const employee = state.employees.find(
      (candidate) => candidate.id === input.employee_id
    );
    const shift = state.shifts.find(
      (candidate) => candidate.id === input.shift_id
    );
    const conflicts = shiftConflicts({
      employee,
      shift,
      workDate: input.work_date,
      leaves: state.leaves,
      assignments: state.assignments,
      currentAssignmentId: input.assignment_id ?? null,
    }).filter((conflict) => conflict !== 'double_assignment');

    if (conflicts.length > 0) throw new Error(conflicts[0]);
    if (!employee || !shift) throw new Error('invalid_assignment');

    const existing = assignmentOnDate(
      input.employee_id,
      input.work_date,
      state.assignments
    );

    if (existing) {
      state.assignments = state.assignments.map((assignment) =>
        assignment.id === existing.id
          ? {
              ...assignment,
              shift_id: shift.id,
              branch_id: input.branch_id,
            }
          : assignment
      );
    } else {
      state.assignments = [
        ...state.assignments,
        {
          id: demoId(),
          company_id: state.company.id,
          employee_id: employee.id,
          shift_id: shift.id,
          branch_id: input.branch_id,
          work_date: input.work_date,
        },
      ];
    }
    return state;
  });
}

export function demoRemoveAssignment(id: string): DemoState {
  return updateDemo((state) => {
    state.assignments = state.assignments.filter(
      (assignment) => assignment.id !== id
    );
    return state;
  });
}

// ---------------------------------------------------------------------------
// Company notification preferences & personal opt-out
// ---------------------------------------------------------------------------

export function demoUpdateNotificationSettings(
  settings: NotificationSettings
): DemoState {
  return updateDemo((state) => {
    state.company = {
      ...state.company,
      settings: writeNotificationSettings(state.company, settings),
    };
    return state;
  });
}

export function demoSetWhatsappOptOut(optOut: boolean): DemoState {
  return updateDemo((state) => {
    state.profile = { ...state.profile, whatsapp_opt_out: optOut };
    state.employees = state.employees.map((employee) =>
      employee.id === state.profile.id
        ? { ...employee, whatsapp_opt_out: optOut }
        : employee
    );
    return state;
  });
}

// ---- AI features (AI Features Spec §0.3) ----

/** Upsert a flag produced by any F-feature rule engine. */
export function demoSaveAiFlag(flag: AiFlagRow): DemoState {
  return updateDemo((state) => {
    state.ai_flags = [
      flag,
      ...state.ai_flags.filter((existing) => existing.id !== flag.id),
    ];
    return state;
  });
}

/**
 * Human-in-the-loop review (spec §0.1.1). The reviewer is always the
 * profile the local user is acting as — manager or owner.
 */
export function demoReviewAiFlag(
  flagId: string,
  status: Exclude<AiFlagStatus, 'open'>,
  note?: string | null
): DemoState {
  return updateDemo((state) => {
    state.ai_flags = state.ai_flags.map((flag) =>
      flag.id === flagId
        ? reviewAiFlag(flag, { status, note, reviewerId: state.profile.id })
        : flag
    );
    return state;
  });
}

/** Append an audit entry, newest first, bounded (spec §0.1.5). */
export function demoLogAiAudit(entry: AiAuditRow): DemoState {
  return updateDemo((state) => {
    state.ai_audit_log = trimAuditLog([
      entry,
      ...state.ai_audit_log.filter((existing) => existing.id !== entry.id),
    ]);
    return state;
  });
}

/** Per-company feature switch + thresholds (spec §0.3, Testing/Rollout). */
export function demoUpdateAiSetting(
  feature: AiFeatureCode,
  patch: Partial<
    Pick<
      AiSettingRow,
      'enabled' | 'thresholds_json' | 'model_name' | 'language_default'
    >
  >
): DemoState {
  return updateDemo((state) => {
    const existing = state.ai_settings.find(
      (setting) => setting.feature_code === feature
    );
    const next: AiSettingRow = existing
      ? {
          ...existing,
          ...patch,
          thresholds_json:
            patch.thresholds_json === undefined
              ? existing.thresholds_json
              : {
                  ...(typeof existing.thresholds_json === 'object' &&
                  existing.thresholds_json !== null &&
                  !Array.isArray(existing.thresholds_json)
                    ? (existing.thresholds_json as object)
                    : {}),
                  ...(patch.thresholds_json as object),
                },
          updated_at: new Date().toISOString(),
        }
      : {
          ...defaultAiSettings(state.company.id).find(
            (setting) => setting.feature_code === feature
          )!,
          ...patch,
          updated_at: new Date().toISOString(),
        };
    state.ai_settings = [
      ...(existing
        ? state.ai_settings.filter((s) => s.feature_code !== feature)
        : state.ai_settings),
      next,
    ];
    return state;
  });
}
