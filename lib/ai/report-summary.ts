/**
 * F3 — AI-written report summaries (AI Features Spec F3).
 *
 * The model is fed period totals, never personal rows, so the first
 * job here is reducing the report window to aggregates. The
 * deterministic narrative is Local Mode's answer and the fallback a
 * missing, slow or over-creative model gets (§0.1.3); every number it
 * prints also exists in the aggregates it was given (F3 acceptance).
 */
import type {
  AiAuditRow,
  AttendanceLog,
  BreakRow,
  Contract,
  Employee,
  LeaveRequest,
} from '@/lib/supabase/types';
import type { ReportKind } from '@/lib/reports/build';
import type { PayrollRow } from '@/lib/payroll/rows';
import {
  countDaysInWindow,
  round2,
  type DayWindow,
} from '@/lib/payroll/calculate';
import { shiftIso } from '@/lib/analytics/attendance';
import { daysUntilEnd } from '@/lib/contracts/rules';
import { buildAiAuditEntry } from '@/lib/ai/audit';
import { hasAiProvider, runAiJson } from '@/lib/ai/provider';
import { defaultThresholds, type AiThresholds } from '@/lib/ai/rules';

const HOURS_PER_DAY = 8;

/** 1 dp, because a summary that says 91.34% is not concise. */
function r1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

export interface ReportTargets {
  attendance_target_pct: number;
  late_avg_target_minutes: number;
  break_max_minutes: number;
  overtime_share_max_pct: number;
  renewal_alert_days: number;
}

/**
 * Thresholds are per-company (spec §0.3), so they travel with the
 * aggregates: a number in the input is a number the summary may print.
 * ai_settings is the single source of truth for the values.
 */
export function f3Targets(thresholds: AiThresholds): ReportTargets {
  const base = defaultThresholds('F3');
  const number = (key: keyof ReportTargets): number => {
    const value = thresholds[key] ?? base[key];
    return typeof value === 'number' ? value : Number(value);
  };
  return {
    attendance_target_pct: number('attendance_target_pct'),
    late_avg_target_minutes: number('late_avg_target_minutes'),
    break_max_minutes: number('break_max_minutes'),
    overtime_share_max_pct: number('overtime_share_max_pct'),
    renewal_alert_days: number('renewal_alert_days'),
  };
}

export interface TeamAttendance {
  department: string;
  headcount: number;
  scheduled_person_days: number;
  present_person_days: number;
  rate_pct: number;
}

export interface ReportAggregates {
  report: ReportKind;
  period: {
    from: string;
    to: string;
    previous_from: string;
    previous_to: string;
    working_days: number;
    days: number;
  };
  targets: ReportTargets;
  headcount_active: number;
  attendance: {
    scheduled_person_days: number;
    present_person_days: number;
    absent_person_days: number;
    leave_person_days: number;
    rate_pct: number;
    previous_rate_pct: number | null;
    rate_change_points: number | null;
  };
  lateness: {
    incidents: number;
    total_minutes: number;
    average_minutes: number | null;
  };
  hours: {
    worked: number;
    overtime: number;
    overtime_share_pct: number;
    previous_overtime: number | null;
  };
  breaks: { logged: number; average_minutes: number | null };
  leave: { days_used: number; pending_requests: number };
  teams: { best: TeamAttendance | null; worst: TeamAttendance | null };
  contracts: { on_file: number; expiring_within_alert_days: number };
  payroll: { rows: number; net_total: number };
}

export interface AggregateInput {
  kind: ReportKind;
  employees: Employee[];
  logs: AttendanceLog[];
  leaves: LeaveRequest[];
  breaks?: BreakRow[];
  contracts?: Contract[];
  payroll?: PayrollRow[];
  from: string;
  to: string;
  todayIso: string;
  weekendDays?: number[];
  /** ai_settings thresholds for F3 (spec §0.3); defaults when omitted. */
  thresholds?: AiThresholds;
}

function activeOnly(employees: Employee[]): Employee[] {
  return employees.filter((e) => e.status === 'active');
}

function inRange(logs: AttendanceLog[], from: string, to: string): AttendanceLog[] {
  return logs.filter((l) => l.work_date >= from && l.work_date <= to);
}

function overtimeMinutes(logs: AttendanceLog[]): number {
  const threshold = HOURS_PER_DAY * 60;
  return logs.reduce(
    (sum, l) =>
      l.check_in_at
        ? sum + Math.max(0, (l.worked_minutes ?? 0) - threshold)
        : sum,
    0
  );
}

function workedMinutes(logs: AttendanceLog[]): number {
  return logs.reduce((sum, l) => sum + (l.worked_minutes ?? 0), 0);
}

function daysBetweenInclusive(from: string, to: string): number {
  const a = new Date(`${from}T00:00:00Z`).getTime();
  const b = new Date(`${to}T00:00:00Z`).getTime();
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

/** Calendar days that could be worked, for the headline's "across N days". */
function workingDays(from: string, to: string, todayIso: string, weekend: number[]): number {
  const last = to < todayIso ? to : todayIso;
  let count = 0;
  for (let day = from; day <= last; day = shiftIso(day, 1)) {
    if (!weekend.includes(new Date(`${day}T00:00:00Z`).getUTCDay())) count += 1;
  }
  return count;
}

interface DayTotals {
  scheduled: number;
  present: number;
  absent: number;
  leave: number;
}

function personDayTotals(
  employees: Employee[],
  logs: AttendanceLog[],
  leaves: LeaveRequest[],
  window: DayWindow
): DayTotals {
  return employees.reduce<DayTotals>(
    (total, employee) => {
      const counts = countDaysInWindow(employee, logs, leaves, window);
      return {
        scheduled: total.scheduled + counts.scheduled,
        present: total.present + counts.present,
        absent: total.absent + counts.absent,
        leave: total.leave + counts.paidLeave + counts.unpaidLeave,
      };
    },
    { scheduled: 0, present: 0, absent: 0, leave: 0 }
  );
}

function rateOf(totals: DayTotals): number {
  return totals.scheduled > 0 ? r1((totals.present / totals.scheduled) * 100) : 0;
}

function teamRates(
  employees: Employee[],
  logs: AttendanceLog[],
  leaves: LeaveRequest[],
  window: DayWindow
): TeamAttendance[] {
  const groups = new Map<string, Employee[]>();
  for (const employee of employees) {
    const name = (employee.department ?? '').trim();
    if (!name) continue;
    groups.set(name, [...(groups.get(name) ?? []), employee]);
  }
  const rows: TeamAttendance[] = [];
  for (const [department, members] of groups) {
    const totals = personDayTotals(members, logs, leaves, window);
    if (totals.scheduled <= 0) continue;
    rows.push({
      department,
      headcount: members.length,
      scheduled_person_days: totals.scheduled,
      present_person_days: totals.present,
      rate_pct: rateOf(totals),
    });
  }
  return rows.sort((a, b) => b.rate_pct - a.rate_pct);
}

function breakMinutesIn(breaks: BreakRow[], from: string, to: string): number[] {
  return breaks
    .filter((b) => b.work_date >= from && b.work_date <= to && b.ended_at)
    .map((b) =>
      Math.max(
        0,
        Math.round(
          (new Date(b.ended_at as string).getTime() -
            new Date(b.started_at).getTime()) /
            60000
        )
      )
    );
}

/** Period totals for one report window — the only thing F3 sends to a model. */
export function computeReportAggregates(
  input: AggregateInput
): ReportAggregates {
  const weekend = input.weekendDays ?? [5, 6];
  const targets = f3Targets(input.thresholds ?? {});
  const employees = activeOnly(input.employees);
  const from = input.from;
  const to = input.to;
  const days = daysBetweenInclusive(from, to);
  const previousTo = shiftIso(from, -1);
  const previousFrom = shiftIso(previousTo, -(days - 1));

  const window: DayWindow = {
    from,
    to,
    todayIso: input.todayIso,
    weekendDays: weekend,
  };
  const previousWindow: DayWindow = {
    ...window,
    from: previousFrom,
    to: previousTo,
  };

  const totals = personDayTotals(employees, input.logs, input.leaves, window);
  const previousTotals = personDayTotals(
    employees,
    input.logs,
    input.leaves,
    previousWindow
  );
  const rate = rateOf(totals);
  const previousRate =
    previousTotals.scheduled > 0 ? rateOf(previousTotals) : null;

  const logs = inRange(input.logs, from, to);
  const previousOvertimeMinutes = overtimeMinutes(inRange(input.logs, previousFrom, previousTo));
  const overtime = r1(overtimeMinutes(logs) / 60);
  const worked = r1(workedMinutes(logs) / 60);
  const lateMinutes = logs.reduce((sum, l) => sum + (l.late_minutes ?? 0), 0);
  const incidents = logs.filter((l) => (l.late_minutes ?? 0) > 0).length;

  const durations = breakMinutesIn(input.breaks ?? [], from, to);
  const teams = teamRates(employees, input.logs, input.leaves, window);

  const contracts = input.contracts ?? [];
  const expiring = contracts.filter((contract) => {
    const left = daysUntilEnd(contract, input.todayIso);
    return left !== null && left >= 0 && left <= targets.renewal_alert_days;
  }).length;

  const payrollRows = input.payroll ?? [];

  return {
    report: input.kind,
    period: {
      from,
      to,
      previous_from: previousFrom,
      previous_to: previousTo,
      working_days: workingDays(from, to, input.todayIso, weekend),
      days,
    },
    targets,
    headcount_active: employees.length,
    attendance: {
      scheduled_person_days: totals.scheduled,
      present_person_days: totals.present,
      absent_person_days: totals.absent,
      leave_person_days: totals.leave,
      rate_pct: rate,
      previous_rate_pct: previousRate,
      rate_change_points:
        previousRate === null ? null : r1(rate - previousRate),
    },
    lateness: {
      incidents,
      total_minutes: lateMinutes,
      average_minutes: incidents > 0 ? r1(lateMinutes / incidents) : null,
    },
    hours: {
      worked,
      overtime,
      overtime_share_pct: worked > 0 ? r1((overtime / worked) * 100) : 0,
      previous_overtime:
        previousTotals.scheduled > 0 ? r1(previousOvertimeMinutes / 60) : null,
    },
    breaks: {
      logged: durations.length,
      average_minutes:
        durations.length > 0
          ? r1(durations.reduce((sum, m) => sum + m, 0) / durations.length)
          : null,
    },
    leave: {
      days_used: totals.leave,
      pending_requests: input.leaves.filter(
        (l) =>
          l.status === 'pending' &&
          l.start_date <= to &&
          (l.end_date ?? l.start_date) >= from
      ).length,
    },
    teams: {
      best: teams.length > 1 ? teams[0] : null,
      worst: teams.length > 1 ? teams[teams.length - 1] : null,
    },
    contracts: { on_file: contracts.length, expiring_within_alert_days: expiring },
    payroll: {
      rows: payrollRows.length,
      net_total: round2(
        payrollRows.reduce((sum, row) => sum + Number(row.net ?? 0), 0)
      ),
    },
  };
}

export interface ReportSummaryParts {
  headline: string;
  key_findings: string[];
  risks: string[];
  suggested_actions: string[];
}

export interface ReportSummary extends ReportSummaryParts {
  source: 'ai' | 'rules';
  model: string;
  language: 'ar' | 'en';
  report: ReportKind;
  period_from: string;
  period_to: string;
  generated_at: string;
}

export const F3_OUTPUT_SHAPE =
  'Return JSON with: headline (1 sentence), key_findings (3-5 bullets), risks (0-3 bullets), suggested_actions (0-3 bullets).';

/** Quoted from the spec's F3 prompt, with {language} resolved. */
export function f3SystemPrompt(language: 'ar' | 'en'): string {
  const tongue = language === 'ar' ? 'Arabic' : 'English';
  return [
    'You are an HR analytics assistant.',
    `Using only the numbers provided, write a concise report summary in ${tongue}.`,
    'Do not invent numbers.',
    'Do not speculate about the reasons for individual employees.',
    'Return JSON only, no prose around it.',
    F3_OUTPUT_SHAPE,
  ].join(' ');
}

/**
 * Local Mode's summary, and the fallback text when a model is missing,
 * slow, unparseable or off by a number. Built from the aggregates only,
 * so validateSummaryParts() can never reject it.
 */
export function deterministicSummary(
  aggregates: ReportAggregates,
  language: 'ar' | 'en'
): ReportSummaryParts {
  return language === 'ar' ? narrativeAr(aggregates) : narrativeEn(aggregates);
}

function riskFlags(aggregates: ReportAggregates) {
  const { attendance, lateness, hours, contracts, targets } = aggregates;
  return {
    attendanceUnderTarget:
      attendance.scheduled_person_days > 0 &&
      attendance.rate_pct < targets.attendance_target_pct,
    falling: (attendance.rate_change_points ?? 0) < 0,
    late:
      lateness.average_minutes !== null &&
      lateness.average_minutes > targets.late_avg_target_minutes,
    overtime: hours.overtime_share_pct > targets.overtime_share_max_pct,
    longBreaks:
      aggregates.breaks.average_minutes !== null &&
      aggregates.breaks.average_minutes > targets.break_max_minutes,
    renewals: contracts.expiring_within_alert_days > 0,
    pendingLeave: aggregates.leave.pending_requests > 0,
  };
}

/** "1 working day" / "3 working days" so quoted counts read as English. */
function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function narrativeEn(a: ReportAggregates): ReportSummaryParts {
  const risks = riskFlags(a);
  const findings: string[] = [];
  const riskLines: string[] = [];
  const actions: string[] = [];

  const change =
    a.attendance.rate_change_points === null
      ? ''
      : ` (${count(Math.abs(a.attendance.rate_change_points), 'point')} ${
          a.attendance.rate_change_points >= 0 ? 'up' : 'down'
        } on the previous period)`;

  let headline: string;
  if (a.attendance.scheduled_person_days > 0) {
    headline = `Attendance ran at ${a.attendance.rate_pct}% over ${count(a.period.working_days, 'working day')} for ${count(a.headcount_active, 'active employee')}${change}.`;
  } else if (a.payroll.rows > 0) {
    headline = `Payroll for ${a.period.from} to ${a.period.to} covers ${count(a.payroll.rows, 'employee')} at ${a.payroll.net_total} SAR net.`;
  } else if (a.contracts.on_file > 0) {
    headline = `${count(a.contracts.on_file, 'contract')} on file and ${a.contracts.expiring_within_alert_days} ending within ${count(a.targets.renewal_alert_days, 'day')}.`;
  } else {
    headline = `No attendance was recorded between ${a.period.from} and ${a.period.to}.`;
  }

  if (a.attendance.scheduled_person_days > 0) {
    findings.push(
      `${a.attendance.present_person_days} of ${count(a.attendance.scheduled_person_days, 'scheduled person-day')} were worked; ${count(a.attendance.absent_person_days, 'day')} absent and ${count(a.attendance.leave_person_days, 'day')} on approved leave.`
    );
  }
  if (a.lateness.incidents > 0) {
    findings.push(
      `${count(a.lateness.incidents, 'late start', 'late starts')} added ${a.lateness.total_minutes} minutes, an average of ${a.lateness.average_minutes} minutes.`
    );
  }
  if (a.hours.worked > 0) {
    const trend =
      a.hours.previous_overtime !== null &&
      a.hours.overtime > a.hours.previous_overtime
        ? `, up from ${a.hours.previous_overtime} in the previous period`
        : '';
    findings.push(
      `${count(a.hours.worked, 'hour')} worked, including ${count(a.hours.overtime, 'hour')} of overtime (${a.hours.overtime_share_pct}%${trend}).`
    );
  }
  if (a.breaks.logged > 0 && a.breaks.average_minutes !== null) {
    findings.push(
      `Breaks averaged ${a.breaks.average_minutes} minutes across ${count(a.breaks.logged, 'logged break')}.`
    );
  }
  if (a.teams.best && a.teams.worst) {
    findings.push(
      `${a.teams.best.department} led attendance at ${a.teams.best.rate_pct}%; ${a.teams.worst.department} trailed at ${a.teams.worst.rate_pct}%.`
    );
  }
  if (a.leave.days_used > 0 || a.leave.pending_requests > 0) {
    findings.push(
      `Leave: ${count(a.leave.days_used, 'day')} used, ${count(a.leave.pending_requests, 'request')} pending.`
    );
  }
  if (a.payroll.rows > 0) {
    findings.push(
      `Payroll covered ${count(a.payroll.rows, 'employee')} at ${a.payroll.net_total} SAR net.`
    );
  }

  if (risks.attendanceUnderTarget) {
    riskLines.push(
      `Attendance of ${a.attendance.rate_pct}% is below the ${a.targets.attendance_target_pct}% guide.`
    );
  }
  if (risks.falling) {
    riskLines.push(
      `Attendance moved down ${count(Math.abs(a.attendance.rate_change_points ?? 0), 'point')} against ${a.period.previous_from} to ${a.period.previous_to}.`
    );
  }
  if (risks.late) {
    riskLines.push(
      `Average lateness of ${a.lateness.average_minutes} minutes is above the ${a.targets.late_avg_target_minutes}-minute guide.`
    );
  }
  if (risks.overtime) {
    riskLines.push(
      `Overtime reached ${a.hours.overtime_share_pct}% of worked hours, above the ${a.targets.overtime_share_max_pct}% guide.`
    );
  }
  if (risks.longBreaks) {
    riskLines.push(
      `Average break of ${a.breaks.average_minutes} minutes exceeds the ${a.targets.break_max_minutes}-minute daily rest rule.`
    );
  }
  if (risks.renewals) {
    riskLines.push(
      `${count(a.contracts.expiring_within_alert_days, 'contract')} scheduled to end within ${count(a.targets.renewal_alert_days, 'day')}.`
    );
  }

  if (risks.attendanceUnderTarget) {
    actions.push('Plan cover for the days recorded absent in this period.');
  }
  if (risks.falling) {
    actions.push(
      `Compare this period with ${a.period.previous_from} to ${a.period.previous_to} before changing shift times.`
    );
  }
  if (risks.late) {
    actions.push('Re-send the shift start reminder to every team, not to individuals.');
  }
  if (risks.overtime) {
    actions.push('Check whether scheduled shifts can absorb this workload before the next payroll run.');
  }
  if (risks.renewals) {
    actions.push('Open the renewal reviews that fall inside the alert window now.');
  }
  if (risks.pendingLeave) {
    actions.push(
      `Decide the ${count(a.leave.pending_requests, 'pending leave request')} so cover can be planned.`
    );
  }
  if (actions.length === 0) {
    actions.push('No action is flagged for this period.');
  }

  return {
    headline,
    key_findings: findings.slice(0, 5),
    risks: riskLines.slice(0, 3),
    suggested_actions: actions.slice(0, 3),
  };
}

function narrativeAr(a: ReportAggregates): ReportSummaryParts {
  const risks = riskFlags(a);
  const findings: string[] = [];
  const riskLines: string[] = [];
  const actions: string[] = [];

  const change =
    a.attendance.rate_change_points === null
      ? ''
      : ` (${Math.abs(a.attendance.rate_change_points)} نقطة ${
          a.attendance.rate_change_points >= 0 ? 'أعلى' : 'أقل'
        } من الفترة السابقة)`;

  let headline: string;
  if (a.attendance.scheduled_person_days > 0) {
    headline = `بلغ الحضور ${a.attendance.rate_pct}% على مدى ${a.period.working_days} يوم عمل لـ ${a.headcount_active} موظفًا نشطًا${change}.`;
  } else if (a.payroll.rows > 0) {
    headline = `تغطي مسير الرواتب من ${a.period.from} إلى ${a.period.to} عدد ${a.payroll.rows} موظفًا بصافي ${a.payroll.net_total} ريال.`;
  } else if (a.contracts.on_file > 0) {
    headline = `عدد العقود المسجلة ${a.contracts.on_file} وينتهي ${a.contracts.expiring_within_alert_days} منها خلال ${a.targets.renewal_alert_days} يومًا.`;
  } else {
    headline = `لم يُسجل أي حضور بين ${a.period.from} و${a.period.to}.`;
  }

  if (a.attendance.scheduled_person_days > 0) {
    findings.push(
      `تم العمل في ${a.attendance.present_person_days} من ${a.attendance.scheduled_person_days} يوم عمل مجدول، وغاب ${a.attendance.absent_person_days} يومًا وكان ${a.attendance.leave_person_days} يومًا بإجازة معتمدة.`
    );
  }
  if (a.lateness.incidents > 0) {
    findings.push(
      `سُجلت ${a.lateness.incidents} حالات تأخير بإجمالي ${a.lateness.total_minutes} دقيقة، بمتوسط ${a.lateness.average_minutes} دقيقة.`
    );
  }
  if (a.hours.worked > 0) {
    const trend =
      a.hours.previous_overtime !== null &&
      a.hours.overtime > a.hours.previous_overtime
        ? `، بارتفاع من ${a.hours.previous_overtime} في الفترة السابقة`
        : '';
    findings.push(
      `بلغت ساعات العمل ${a.hours.worked} ساعة، منها ${a.hours.overtime} ساعة إضافية (${a.hours.overtime_share_pct}%${trend}).`
    );
  }
  if (a.breaks.logged > 0 && a.breaks.average_minutes !== null) {
    findings.push(
      `متوسط الاستراحة ${a.breaks.average_minutes} دقيقة على ${a.breaks.logged} استراحة مسجلة.`
    );
  }
  if (a.teams.best && a.teams.worst) {
    findings.push(
      `الأفضل حضورًا قسم ${a.teams.best.department} بنسبة ${a.teams.best.rate_pct}%، والأقل قسم ${a.teams.worst.department} بنسبة ${a.teams.worst.rate_pct}%.`
    );
  }
  if (a.leave.days_used > 0 || a.leave.pending_requests > 0) {
    findings.push(
      `استُهلك ${a.leave.days_used} يوم إجازة وهناك ${a.leave.pending_requests} طلب قيد المراجعة.`
    );
  }
  if (a.payroll.rows > 0) {
    findings.push(
      `عدد كشوف الرواتب ${a.payroll.rows} بصافي إجمالي ${a.payroll.net_total} ريال.`
    );
  }

  if (risks.attendanceUnderTarget) {
    riskLines.push(
      `الحضور ${a.attendance.rate_pct}% أقل من الدليل الإرشادي ${a.targets.attendance_target_pct}%.`
    );
  }
  if (risks.falling) {
    riskLines.push(
      `انخفض الحضور ${Math.abs(a.attendance.rate_change_points ?? 0)} نقطة مقارنة بالفترة من ${a.period.previous_from} إلى ${a.period.previous_to}.`
    );
  }
  if (risks.late) {
    riskLines.push(
      `متوسط التأخير ${a.lateness.average_minutes} دقيقة يتجاوز دليل ${a.targets.late_avg_target_minutes} دقيقة.`
    );
  }
  if (risks.overtime) {
    riskLines.push(
      `بلغت الساعات الإضافية ${a.hours.overtime_share_pct}% من ساعات العمل، أي أكثر من ${a.targets.overtime_share_max_pct}%.`
    );
  }
  if (risks.longBreaks) {
    riskLines.push(
      `متوسط الاستراحة ${a.breaks.average_minutes} دقيقة يتجاوز حد ${a.targets.break_max_minutes} دقيقة.`
    );
  }
  if (risks.renewals) {
    riskLines.push(
      `${a.contracts.expiring_within_alert_days} عقدًا تنتهي خلال ${a.targets.renewal_alert_days} يومًا.`
    );
  }

  if (risks.attendanceUnderTarget) {
    actions.push('خطط للتغطية في الأيام المسجلة كغياب في هذه الفترة.');
  }
  if (risks.falling) {
    actions.push(
      `قارن هذه الفترة بالفترة من ${a.period.previous_from} إلى ${a.period.previous_to} قبل تغيير مواعيد الدوام.`
    );
  }
  if (risks.late) {
    actions.push('أعد إرسال تذكير بداية الدوام لجميع الفرق وليس لأفراد بعينهم.');
  }
  if (risks.overtime) {
    actions.push('تحقق مما إذا كان جدولة الدوام تستوعب هذا الحمل قبل مسير الرواتب القادم.');
  }
  if (risks.renewals) {
    actions.push('ابدأ مراجعة التجديد للعقود داخل نافذة التنبيه الآن.');
  }
  if (risks.pendingLeave) {
    actions.push(
      `بتّ ${a.leave.pending_requests} طلب إجازة معلق حتى تُخطط التغطية.`
    );
  }
  if (actions.length === 0) {
    actions.push('لا يوجد إجراء مطلوب لهذه الفترة.');
  }

  return {
    headline,
    key_findings: findings.slice(0, 5),
    risks: riskLines.slice(0, 3),
    suggested_actions: actions.slice(0, 3),
  };
}

/* -------------------------------------------------------------------------
 * Number validation (F3 acceptance: every number in the summary exists in
 * the input; reject once and retry).
 * ---------------------------------------------------------------------- */

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Western/Arabic-Indic digits and thousands separators all become
 *  one comparable ASCII form before the lookup. */
export function normalizeDigits(text: string): string {
  let out = '';
  for (const char of text) {
    const arabicIndex = ARABIC_DIGITS.indexOf(char);
    const persianIndex = PERSIAN_DIGITS.indexOf(char);
    if (arabicIndex >= 0) out += String(arabicIndex);
    else if (persianIndex >= 0) out += String(persianIndex);
    else out += char;
  }
  return out
    .replace(/\u066C|\u00A0/g, '')
    .replace(/\u066B/g, '.')
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '');
}

function numberRuns(text: string): string[] {
  return normalizeDigits(text).match(/\d+(?:\.\d+)?/g) ?? [];
}

/** Every number the summary is allowed to print, including the display
 *  rounding a concise sentence needs (91.7% may be written 92%). */
export function allowedNumbers(aggregates: ReportAggregates): Set<string> {
  const allowed = new Set<string>();
  for (const run of numberRuns(JSON.stringify(aggregates))) {
    allowed.add(run);
    const value = Number(run);
    if (!Number.isFinite(value)) continue;
    allowed.add(String(Math.round(value)));
    allowed.add(String(r1(value)));
    allowed.add(String(round2(value)));
    allowed.add(String(Math.floor(value)));
  }
  return allowed;
}

export function numbersRejected(
  parts: ReportSummaryParts,
  aggregates: ReportAggregates,
  allowed: Set<string> = allowedNumbers(aggregates)
): string[] {
  const text = [
    parts.headline,
    ...parts.key_findings,
    ...parts.risks,
    ...parts.suggested_actions,
  ].join(' ');
  const offenders = new Set<string>();
  for (const run of numberRuns(text)) {
    if (!allowed.has(run)) offenders.add(run);
  }
  return [...offenders];
}

export function validateSummaryParts(
  parts: ReportSummaryParts,
  aggregates: ReportAggregates
): { ok: boolean; offenders: string[] } {
  const offenders = numbersRejected(parts, aggregates);
  return { ok: offenders.length === 0, offenders };
}

/* -------------------------------------------------------------------------
 * Provider output parsing
 * ---------------------------------------------------------------------- */

function stringArray(value: unknown, max: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, max);
}

/** Models wrap JSON in prose or fences, so find the object and read it. */
export function parseSummaryParts(text: string): ReportSummaryParts | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const doc = parsed as Record<string, unknown>;
  const headline =
    typeof doc.headline === 'string'
      ? doc.headline.replace(/\s+/g, ' ').trim()
      : '';
  const keyFindings = stringArray(doc.key_findings, 5);
  if (!headline || keyFindings.length < 3) return null;
  return {
    headline,
    key_findings: keyFindings,
    risks: stringArray(doc.risks, 3),
    suggested_actions: stringArray(doc.suggested_actions, 3),
  };
}

/* -------------------------------------------------------------------------
 * Orchestration — one path for Local Mode and Live Mode
 * ---------------------------------------------------------------------- */

export type ReportSummaryNote =
  | 'disabled'
  | 'no_data'
  | 'provider_fallback'
  | 'numbers_rejected'
  | null;

export interface ReportSummaryResult {
  summary: ReportSummary | null;
  note: ReportSummaryNote;
  audit: AiAuditRow;
}

export interface GenerateSummaryOptions {
  /** Audit row id: the caller's own namespace (demoId in Local Mode,
   *  a database uuid in Live Mode). */
  id: string;
  companyId: string;
  language: 'ar' | 'en';
  userId?: string | null;
  role?: string;
  nowIso?: string;
  timeoutMs?: number;
}

function hasNothingToSay(aggregates: ReportAggregates): boolean {
  return (
    aggregates.attendance.scheduled_person_days === 0 &&
    aggregates.payroll.rows === 0 &&
    aggregates.contracts.on_file === 0 &&
    aggregates.leave.days_used === 0 &&
    aggregates.lateness.incidents === 0
  );
}

function correctionNote(language: 'ar' | 'en', offenders: string[]): string {
  return language === 'ar'
    ? `القيم ${offenders.join('، ')} غير موجودة في الأرقام المرسلة. أعد الصياغة مستخدمًا القيم المقدمة فقط.`
    : `The values ${offenders.join(', ')} do not appear in the supplied numbers. Rewrite using only the numbers provided.`;
}

/**
 * Ask the model once, reject and retry once when it invents a number,
 * and fall back to the deterministic narrative otherwise. The audit row
 * is returned rather than written so Local Mode and Live Mode can each
 * persist it in their own store (spec §0.1.5).
 */
export async function generateReportSummary(
  aggregates: ReportAggregates,
  options: GenerateSummaryOptions
): Promise<ReportSummaryResult> {
  const occurredAt = options.nowIso ?? new Date().toISOString();
  const inputSummary = `F3 ${aggregates.report} ${aggregates.period.from}..${aggregates.period.to}, ${aggregates.headcount_active} employees`;

  const finish = (
    parts: ReportSummaryParts | null,
    source: 'ai' | 'rules',
    model: string,
    note: ReportSummaryNote,
    status: 'ok' | 'error' | 'fallback',
    latencyMs: number | null
  ): ReportSummaryResult => ({
    summary: parts
      ? {
          ...parts,
          source,
          model,
          language: options.language,
          report: aggregates.report,
          period_from: aggregates.period.from,
          period_to: aggregates.period.to,
          generated_at: occurredAt,
        }
      : null,
    note,
    audit: buildAiAuditEntry({
      id: options.id,
      companyId: options.companyId,
      feature: 'F3',
      userId: options.userId,
      role: options.role,
      inputSummary,
      outputSummary: parts?.headline ?? '',
      modelUsed: model,
      latencyMs,
      status,
      occurredAt,
    }),
  });

  if (hasNothingToSay(aggregates)) {
    return finish(null, 'rules', 'rules', 'no_data', 'fallback', 0);
  }

  const localParts = deterministicSummary(aggregates, options.language);
  if (!hasAiProvider()) {
    return finish(localParts, 'rules', 'rules', null, 'fallback', 0);
  }

  const allowed = allowedNumbers(aggregates);
  const request = {
    feature: 'F3' as const,
    language: options.language,
    system: f3SystemPrompt(options.language),
    userJson: { aggregates, targets: aggregates.targets, shape: F3_OUTPUT_SHAPE },
    temperature: 0.2,
    timeoutMs: options.timeoutMs ?? 5000,
  };

  const first = await runAiJson(request, () => JSON.stringify(localParts));
  const firstParts =
    first.outcome.status === 'ok' ? parseSummaryParts(first.text) : null;
  if (firstParts && validateSummaryParts(firstParts, aggregates).ok === false) {
    // Held for the retry, then discarded if the second answer is bad too.
    const offenders = numbersRejected(firstParts, aggregates, allowed);
    const second = await runAiJson(
      {
        ...request,
        userJson: {
          ...request.userJson,
          correction: correctionNote(options.language, offenders),
        },
      },
      () => JSON.stringify(localParts)
    );
    const secondParts =
      second.outcome.status === 'ok' ? parseSummaryParts(second.text) : null;
    if (secondParts && validateSummaryParts(secondParts, aggregates).ok) {
      return finish(
        secondParts,
        'ai',
        second.outcome.model,
        null,
        'ok',
        second.outcome.latencyMs
      );
    }
    return finish(
      localParts,
      'rules',
      second.outcome.model,
      secondParts ? 'numbers_rejected' : 'provider_fallback',
      'fallback',
      second.outcome.latencyMs
    );
  }

  if (firstParts) {
    return finish(
      firstParts,
      'ai',
      first.outcome.model,
      null,
      'ok',
      first.outcome.latencyMs
    );
  }

  return finish(
    localParts,
    'rules',
    first.outcome.model,
    'provider_fallback',
    'fallback',
    first.outcome.latencyMs
  );
}
