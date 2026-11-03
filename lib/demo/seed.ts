import type {
  AttendanceLog,
  AiAuditRow,
  AiFlagRow,
  AiSettingRow,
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
import {
  buildAiFlag,
  defaultAiSettings,
  reviewAiFlag,
} from '@/lib/ai/rules';
import { buildAiAuditEntry } from '@/lib/ai/audit';
import { LOCATION_RISK_FLAG_TYPE } from '@/lib/ai/location-risk';
import {
  buildChartOfAccounts,
  payrollAccrual,
  payrollPayment,
  type Account,
  type JournalEntry,
} from '@/lib/accounting/ledger';
import { monthEndOf } from '@/lib/payroll/calculate';
import { addDays, toDateInputValue, todayInZone } from '@/lib/dates';
import { startOfWeekIso, weekDates } from '@/lib/shifts/rules';

/**
 * Deterministic, UUID-shaped, obviously-synthetic ids for Demo Mode.
 * Demo state lives ONLY in the browser (localStorage) and is cleared on
 * real login, so these can never collide with real database UUIDs
 * (ATTENDAI_SPEC.md Section 8, bug #7).
 */
export function demoId(): string {
  const hex = (v: number, len: number) =>
    Math.floor(v).toString(16).padStart(len, '0');
  const r = () => Math.random() * 0xffffffff;
  return `${hex(r(), 8)}-${hex(r() % 0xffff, 4)}-4${hex(r() % 0xfff, 3)}-a${hex(r() % 0xfff, 3)}-${hex(r(), 8)}${hex(r() % 0xffff, 4)}`;
}

export type DemoRole = 'employee' | 'manager' | 'owner';

export interface DemoState {
  /**
   * Bumped whenever the seeded shape or content changes. A browser
   * still holding an older seed is rebuilt instead of rendering a
   * demo that looks broken (e.g. a payroll month with no history).
   */
  seed_version: number;
  role: DemoRole;
  /**
   * The employee the local user last viewed as. Switching to the
   * manager workspace and back returns to the same person instead
   * of rebuilding the seed.
   */
  local_employee_id?: string | null;
  session: { user: { id: string; email: string } };
  profile: Employee;
  company: Company;
  employees: Employee[];
  branches: Branch[];
  shifts: Shift[];
  assignments: ShiftAssignment[];
  attendance: AttendanceLog[];
  breaks: BreakRow[];
  leaves: LeaveRequest[];
  contracts: Contract[];
  payslips: Payslip[];
  /** Payroll ledger: the chart of accounts and every posted entry. */
  accounts: Account[];
  journal: JournalEntry[];
  bills: Bill[];
  notifications: NotificationRow[];
  /** AI Features Spec §0.3 shared tables, local editions. */
  ai_flags: AiFlagRow[];
  ai_settings: AiSettingRow[];
  ai_audit_log: AiAuditRow[];
}

const AR = 'ar';

/** Bump when a seed change makes older demo data misleading. */
export const DEMO_SEED_VERSION = 4;

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600 * 1000).toISOString();
}

/**
 * A past check-in position: the head office, nudged by a believable
 * amount. Real positioning drifts by tens of metres between days, and
 * F2 reads a point repeated to the metre as the signature of a pinned
 * location — so the seed must not look like that, or every demo
 * check-in would be queued for review.
 */
function driftedBranchPosition(dayNumber: number, employeeIndex: number) {
  const drift_m = 20 + (((employeeIndex * 7 + dayNumber * 11) % 9) * 5);
  const signed = (employeeIndex + dayNumber) % 2 === 0 ? drift_m : -drift_m;
  const perLatDegree = 1 / 111_320;
  const perLngDegree =
    1 / (111_320 * Math.cos((24.7136 * Math.PI) / 180));
  return {
    lat: Number((24.7136 + signed * perLatDegree).toFixed(6)),
    lng: Number((46.6753 + signed * perLngDegree).toFixed(6)),
    distance_m: drift_m,
  };
}

function atHourToday(h: number, minute = 0): string {
  // Build a local-time anchor relative to "now" so the demo always
  // shows today's data regardless of when it is opened.
  const now = new Date();
  const target = new Date(now);
  target.setHours(h, minute, 0, 0);
  if (target.getTime() > now.getTime()) {
    // Opened late at night / early morning, before the working day
    // started. Rolling back one day keeps the displayed clock time
    // (07:58, 08:40 …) believable instead of collapsing every
    // check-in onto "now".
    target.setDate(target.getDate() - 1);
  }
  return target.toISOString();
}

function daysFromNowISO(days: number): string {
  return new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
}

function dateInputFromNow(days: number): string {
  return toDateInputValue(addDays(new Date(), days));
}

export function buildDemoSeed(role: DemoRole): DemoState {
  const today = todayInZone();
  const companyId = demoId();

  // People (demo user is highlighted by `role` below)
  const youId = demoId();
  const sarahId = demoId();
  const mohammedId = demoId();
  const fatimaId = demoId();
  const khalidId = demoId();
  const nouraId = demoId();
  const omarId = demoId();

  const base: Omit<Employee, 'id' | 'role'> = {
    company_id: companyId,
    email: '',
    full_name: '',
    full_name_ar: '',
    phone: '+966500000000',
    department: 'Operations',
    position: 'Coordinator',
    nationality: 'Saudi',
    national_id_iqama: '1000000000',
    hire_date: '2023-01-15',
    status: 'active',
    leave_balance: 21,
    base_salary: 8000,
    housing_allowance: 1500,
    transport_allowance: 500,
    other_allowance: 0,
    manager_id: null,
    avatar_url: null,
    whatsapp_opt_out: false,
    created_at: hoursAgo(24 * 30),
  };

  const employees: Employee[] = [
    {
      ...base,
      id: sarahId,
      full_name: 'Sara Al-Qahtani',
      full_name_ar: 'سارة القحطاني',
      email: 'sara@example.attendai',
      role: 'manager',
      department: 'Operations',
      position: 'Operations Manager',
      base_salary: 14000,
      leave_balance: 18,
    },
    {
      ...base,
      id: youId,
      full_name:
        role === 'employee' ? 'Ahmed Al-Salem' : 'You (Owner)',
      full_name_ar: role === 'employee' ? 'أحمد السالم' : 'أنت (المالك)',
      email: role === 'employee' ? 'ahmed@example.attendai' : 'owner@example.attendai',
      role: role === 'employee' ? 'employee' : 'owner',
      department: role === 'employee' ? 'Operations' : null,
      position: role === 'employee' ? 'Field Coordinator' : null,
      base_salary: 8000,
      leave_balance: 21,
      manager_id: role === 'employee' ? sarahId : null,
    },
    {
      ...base,
      id: mohammedId,
      full_name: 'Mohammed Al-Rashid',
      full_name_ar: 'محمد الرشيد',
      email: 'mohammed@example.attendai',
      role: 'employee',
      department: 'Operations',
      position: 'Field Coordinator',
      manager_id: sarahId,
    },
    {
      ...base,
      id: fatimaId,
      full_name: 'Fatima Al-Hassan',
      full_name_ar: 'فاطمة الحسن',
      email: 'fatima@example.attendai',
      role: 'employee',
      department: 'HR',
      position: 'HR Specialist',
      manager_id: sarahId,
    },
    {
      ...base,
      id: khalidId,
      full_name: 'Khalid Al-Dosari',
      full_name_ar: 'خالد الدوسري',
      email: 'khalid@example.attendai',
      role: 'employee',
      department: 'Operations',
      position: 'Field Coordinator',
      manager_id: sarahId,
    },
    {
      ...base,
      id: nouraId,
      full_name: 'Noura Al-Amer',
      full_name_ar: 'نور العامر',
      email: 'noura@example.attendai',
      role: 'employee',
      department: 'Finance',
      position: 'Accountant',
      manager_id: sarahId,
    },
    {
      ...base,
      id: omarId,
      full_name: 'Omar Al-Zahrani',
      full_name_ar: 'عمر الزهراني',
      email: 'omar@example.attendai',
      role: 'employee',
      // Intentionally incomplete: powers the "Unlinked accounts" banner (FR-6.5)
      department: null,
      position: null,
      manager_id: sarahId,
    },
  ];

  const branches: Branch[] = [
    {
      id: demoId(),
      company_id: companyId,
      name: 'Head Office — Riyadh',
      lat: 24.7136,
      lng: 46.6753,
      radius_m: 150,
      qr_secret: 'demoqr000000000000',
    },
    {
      id: demoId(),
      company_id: companyId,
      name: 'KAFD Branch',
      lat: 24.705,
      lng: 46.73,
      radius_m: 120,
      qr_secret: 'demoqr111111111111',
    },
  ];

  const shifts: Shift[] = [
    {
      id: demoId(),
      company_id: companyId,
      name: 'Standard (08:00–17:00)',
      start_time: '08:00:00',
      end_time: '17:00:00',
      grace_minutes: 15,
      crosses_midnight: false,
    },
    {
      id: demoId(),
      company_id: companyId,
      name: 'Night Shift (22:00–06:00)',
      start_time: '22:00:00',
      end_time: '06:00:00',
      grace_minutes: 10,
      crosses_midnight: true,
    },
  ];

  const assignments: ShiftAssignment[] = employees
    .filter((e) => e.role === 'employee' && e.status === 'active')
    .flatMap((e) =>
      weekDates(startOfWeekIso(today))
        .slice(0, 5)
        .map((work_date) => ({
          id: demoId(),
          company_id: companyId,
          employee_id: e.id,
          shift_id: shifts[0].id,
          branch_id: branches[0].id,
          work_date,
        }))
    );

  const attendance: AttendanceLog[] = [
    // Mohammed: late by 25 min
    {
      id: demoId(),
      company_id: companyId,
      employee_id: mohammedId,
      work_date: today,
      check_in_at: atHourToday(8, 40),
      check_out_at: null,
      method: 'gps',
      lat: 24.7136,
      lng: 46.6753,
      accuracy_m: 9,
      distance_m: 21,
      status: 'late',
      late_minutes: 25,
      worked_minutes: 0,
      notes: null,
    },
    // Sara (manager): present
    {
      id: demoId(),
      company_id: companyId,
      employee_id: sarahId,
      work_date: today,
      check_in_at: atHourToday(7, 58),
      check_out_at: null,
      method: 'biometric',
      lat: 24.7136,
      lng: 46.6753,
      accuracy_m: 5,
      distance_m: 3,
      status: 'present',
      late_minutes: 0,
      worked_minutes: 0,
      notes: null,
    },
    // Fatima: present + currently on an open break
    {
      id: demoId(),
      company_id: companyId,
      employee_id: fatimaId,
      work_date: today,
      check_in_at: atHourToday(7, 55),
      check_out_at: null,
      method: 'gps',
      lat: 24.7136,
      lng: 46.6753,
      accuracy_m: 14,
      distance_m: 11,
      status: 'present',
      late_minutes: 0,
      worked_minutes: 0,
      notes: null,
    },
    // Noura: on approved leave today
    {
      id: demoId(),
      company_id: companyId,
      employee_id: nouraId,
      work_date: today,
      check_in_at: null,
      check_out_at: null,
      method: null,
      lat: null,
      lng: null,
      accuracy_m: null,
      distance_m: null,
      status: 'leave',
      late_minutes: 0,
      worked_minutes: 0,
      notes: 'Annual leave',
    },
    // Khalid: assigned but never checked in → absent (derived in views)
  ];

  // Structured history for payroll and the reports.
  //
  // The hand-written rows above describe *today*; payroll needs a
  // whole month of days. Generated rather than typed so the demo
  // shows a believable attendance rate, and deterministic so two
  // visits on the same day produce the same figures. Weekends are
  // Fri/Sat, matching the seeded company.
  //
  // The window starts on the 1st of last month, not "40 days back":
  // payroll defaults to the previous month, and a partial window
  // would show the first days of it as unexplained absences.
  const historyStart = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  historyStart.setUTCMonth(historyStart.getUTCMonth() - 1);
  const historyStartIso = historyStart.toISOString().slice(0, 10);

  for (const [index, employee] of employees.entries()) {
    if (employee.status !== 'active') continue;

    for (let offset = -1; ; offset -= 1) {
      const date = dateInputFromNow(offset);
      if (date < historyStartIso) break;

      const day = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (day === 5 || day === 6) continue;

      // One absence per employee roughly every two weeks.
      const absent = ((offset + index * 3) % 13 + 13) % 13 === 0;
      if (absent) continue;

      const late = ((offset + index) % 9 + 9) % 9 === 0;
      const overtime = ((offset + index) % 7 + 7) % 7 === 0;
      const position = driftedBranchPosition(Math.abs(offset), index);

      attendance.push({
        id: demoId(),
        company_id: companyId,
        employee_id: employee.id,
        work_date: date,
        check_in_at: new Date(
          `${date}T${late ? '08:25' : '08:00'}:00`
        ).toISOString(),
        check_out_at: new Date(`${date}T17:00:00`).toISOString(),
        method: 'gps',
        lat: position.lat,
        lng: position.lng,
        accuracy_m: 12,
        distance_m: position.distance_m,
        status: late ? 'late' : 'present',
        late_minutes: late ? 25 : 0,
        // A weekly longer day gives the overtime report something
        // to show.
        worked_minutes: overtime ? 540 : 480,
        notes: null,
      });
    }
  }

  const breaks: BreakRow[] = [
    {
      id: demoId(),
      company_id: companyId,
      employee_id: fatimaId,
      work_date: today,
      started_at: hoursAgo(0.5),
      ended_at: null,
    },
    {
      id: demoId(),
      company_id: companyId,
      employee_id: youId,
      work_date: dateInputFromNow(-1),
      started_at: hoursAgo(26),
      ended_at: hoursAgo(25.25), // 45 minutes
    },
  ];

  const leaves: LeaveRequest[] = [
    {
      id: demoId(),
      company_id: companyId,
      employee_id: youId,
      type: 'annual',
      start_date: dateInputFromNow(3),
      end_date: dateInputFromNow(4),
      days: 2,
      reason: AR === 'ar' ? '' : 'Family trip',
      attachment_url: null,
      status: 'pending',
      decided_by: null,
      decided_at: null,
      decision_note: null,
      created_at: hoursAgo(5),
    },
    {
      id: demoId(),
      company_id: companyId,
      employee_id: nouraId,
      type: 'annual',
      start_date: today,
      end_date: today,
      days: 1,
      reason: null,
      attachment_url: null,
      status: 'approved',
      decided_by: sarahId,
      decided_at: hoursAgo(28),
      decision_note: 'Approved',
      created_at: hoursAgo(48),
    },
    {
      id: demoId(),
      company_id: companyId,
      employee_id: mohammedId,
      type: 'sick',
      start_date: dateInputFromNow(-6),
      end_date: dateInputFromNow(-4),
      days: 3,
      reason: 'Medical certificate attached',
      attachment_url: null,
      status: 'approved',
      decided_by: sarahId,
      decided_at: hoursAgo(24 * 7),
      decision_note: null,
      created_at: hoursAgo(24 * 8),
    },
  ];

  const contracts: Contract[] = [
    {
      id: demoId(),
      company_id: companyId,
      employee_id: youId,
      type: 'fixed',
      start_date: dateInputFromNow(-180),
      end_date: dateInputFromNow(45), // expiring soon → alerts panel
      probation_days: 90,
      document_url: null,
      status: 'active',
      renewal_notified_at: null,
    },
    {
      id: demoId(),
      company_id: companyId,
      employee_id: sarahId,
      type: 'indefinite',
      start_date: dateInputFromNow(-720),
      end_date: null,
      probation_days: 90,
      document_url: null,
      status: 'active',
      renewal_notified_at: null,
    },
    {
      id: demoId(),
      company_id: companyId,
      employee_id: mohammedId,
      type: 'fixed',
      start_date: dateInputFromNow(-300),
      end_date: dateInputFromNow(12), // expiring very soon
      probation_days: 90,
      document_url: null,
      status: 'active',
      renewal_notified_at: null,
    },
  ];

  const lastMonth = new Date();
  lastMonth.setDate(1);
  lastMonth.setMonth(lastMonth.getMonth() - 1);

  const payslips: Payslip[] = [
    {
      id: demoId(),
      company_id: companyId,
      employee_id: youId,
      period_month: toDateInputValue(lastMonth),
      base: 8000,
      allowances: 2000,
      overtime: 350,
      deductions: 0,
      gosi_employee: 240,
      net: 10110,
      present_days: 21,
      absent_days: 0,
      unpaid_leave_days: 0,
      overtime_hours: 5.6,
      status: 'paid',
      paid_at: daysFromNowISO(-20),
    },
  ];

  // The books open with the runs the seed already paid, so the ledger
  // and the payslip list agree from the first look.
  const accounts = buildChartOfAccounts(demoId);
  const journal: JournalEntry[] = payslips.flatMap((payslip) => {
    const employeeName =
      employees.find((e) => e.id === payslip.employee_id)?.full_name ??
      'Employee';
    const accrual = payrollAccrual(payslip, {
      id: demoId(),
      employeeName,
      occurredOn: monthEndOf(payslip.period_month),
    });
    if (!payslip.paid_at) return [accrual];
    return [
      accrual,
      payrollPayment(payslip, {
        id: demoId(),
        employeeName,
        occurredOn: toDateInputValue(new Date(payslip.paid_at)),
      }),
    ];
  });

  const bills: Bill[] = [
    {
      id: demoId(),
      company_id: companyId,
      title: 'Office rent',
      category: 'Facilities',
      amount: 12000,
      due_date: dateInputFromNow(5),
      status: 'unpaid',
      paid_at: null,
    },
    {
      id: demoId(),
      company_id: companyId,
      title: 'Electricity',
      category: 'Utilities',
      amount: 850,
      due_date: dateInputFromNow(-10),
      status: 'paid',
      paid_at: daysFromNowISO(-12),
    },
    {
      id: demoId(),
      company_id: companyId,
      title: 'Internet',
      category: 'Utilities',
      amount: 450,
      due_date: dateInputFromNow(-3),
      status: 'overdue',
      paid_at: null,
    },
  ];

  const notifications: NotificationRow[] = [
    {
      id: demoId(),
      company_id: companyId,
      employee_id: youId,
      channel: 'in_app',
      kind: 'system',
      title: 'Welcome to AttendAI Demo',
      body: 'This is local demo data. Nothing is sent to any server.',
      dedupe_key: null,
      delivery_error: null,
      read_at: null,
      sent_at: hoursAgo(1),
      created_at: hoursAgo(1),
    },
    {
      id: demoId(),
      company_id: companyId,
      employee_id: sarahId,
      channel: 'in_app',
      kind: 'leave_request',
      title: 'Leave request pending',
      body: 'Ahmed Al-Salem requested 2 days of annual leave.',
      dedupe_key: null,
      delivery_error: null,
      read_at: null,
      sent_at: hoursAgo(5),
      created_at: hoursAgo(5),
    },
  ];

  const profile = employees.find((e) => e.id === youId)!;

  // AI Features Spec §0.3: the review queue needs something to review
  // in Local Mode. One case per severity, one already decided.
  const aiFlags: AiFlagRow[] = [
    reviewAiFlag(
      buildAiFlag({
        id: demoId(),
        companyId,
        employeeId: employees[3].id,
        feature: 'F6',
        flagType: 'late_pattern',
        severity: 'high',
        reasonText: 'Late on 4 of the last 5 Mondays.',
        evidence: { weekday: 'Monday', late_count: 4, window_days: 60 },
        nowIso: hoursAgo(6),
      }),
      {
        status: 'confirmed',
        reviewerId: profile.id,
        note: 'Talked to the employee about the Monday shift.',
        nowIso: hoursAgo(2),
      }
    ),
    buildAiFlag({
      id: demoId(),
      companyId,
      employeeId: employees[1].id,
      feature: 'F2',
      flagType: LOCATION_RISK_FLAG_TYPE,
      severity: 'medium',
      reasonText:
        'The same coordinates were used on 5 days in a row, closest 0 m apart.',
      evidence: {
        score: 30,
        level: 'medium',
        work_date: dateInputFromNow(-3),
        signals: [
          {
            code: 'repeated_coordinates',
            weight: 30,
            identical_days: 5,
            required_days: 5,
            closest_m: 0,
          },
        ],
      },
      nowIso: hoursAgo(20),
    }),
    buildAiFlag({
      id: demoId(),
      companyId,
      employeeId: null,
      feature: 'F4',
      flagType: 'low_confidence_fields',
      severity: 'low',
      reasonText: 'The contract end date was read with low confidence.',
      evidence: { field: 'end_date', confidence: 0.58 },
      nowIso: hoursAgo(46),
    }),
  ];

  const aiAuditLog: AiAuditRow[] = [
    buildAiAuditEntry({
      id: demoId(),
      companyId,
      feature: 'F6',
      userId: profile.id,
      role: 'manager',
      inputSummary: 'attendance scan, 60-day window',
      outputSummary: '1 pattern raised, 1 within cooldown',
      modelUsed: 'rules',
      latencyMs: 420,
      status: 'fallback',
      occurredAt: hoursAgo(6),
    }),
  ];

  const company: Company = {
    id: companyId,
    name: 'Sample Trading Co.',
    name_ar: 'شركة العيّنة التجارية',
    cr_number: '1010-XXXX',
    logo_url: null,
    timezone: 'Asia/Riyadh',
    weekend_days: [5, 6],
    settings: {
      gps_accuracy_threshold_m: 50,
      notifications: {
        whatsapp: false,
        leave: true,
        contracts: true,
        shifts: true,
        payslips: true,
        late: true,
        breaks: true,
      },
    },
    created_at: hoursAgo(24 * 90),
  };

  return {
    seed_version: DEMO_SEED_VERSION,
    role,
    local_employee_id: role === 'employee' ? youId : null,
    session: {
      user: {
        id: youId,
        email: profile.email ?? 'demo@example.attendai',
      },
    },
    profile,
    company,
    employees,
    branches,
    shifts,
    assignments,
    attendance,
    breaks,
    leaves,
    contracts,
    payslips,
    accounts,
    journal,
    bills,
    notifications,
    ai_flags: aiFlags,
    ai_settings: defaultAiSettings(company.id),
    ai_audit_log: aiAuditLog,
  };
}
