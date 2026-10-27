/**
 * Local Mode assistant (Phase 5).
 *
 * Cloud Humain uses the server-side Anthropic route. Local Mode has
 * no server session and no cloud credentials, so this deterministic
 * assistant answers from the browser database. It is deliberately
 * narrow: useful summaries of the data on screen, not a fake general
 * chatbot.
 */
import type { DemoState } from '@/lib/demo/seed';
import { annualLeaveEntitlement, LABOR_LAW, LABOR_LAW_DISCLAIMER } from '@/lib/labor-law';
import { approvedLeaveOnDate, assignmentOnDate, shiftTimeLabel } from '@/lib/shifts/rules';
import { deliverySummary } from './summary';

function isAr(locale: string): boolean {
  return locale === 'ar';
}

function nameOf(state: DemoState, id: string): string {
  return (
    state.employees.find((employee) => employee.id === id)?.full_name ??
    'Employee'
  );
}

function todaySummary(state: DemoState, locale: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const logs = state.attendance.filter((log) => log.work_date === today);
  const present = logs.filter((log) => log.check_in_at).length;
  const late = logs.filter((log) => log.status === 'late').length;
  const onLeave = state.leaves.filter(
    (leave) =>
      leave.status === 'approved' &&
      leave.start_date <= today &&
      leave.end_date >= today
  ).length;
  const mine = logs.find((log) => log.employee_id === state.profile.id);
  if (isAr(locale)) {
    return `اليوم: ${present} حاضر، ${late} متأخر، ${onLeave} في إجازة.\n${
      mine?.check_in_at
        ? `حضورك مسجل الساعة ${new Date(mine.check_in_at).toLocaleTimeString('ar-SA', {
            hour: '2-digit',
            minute: '2-digit',
          })}.`
        : 'لم تسجل حضورك بعد اليوم.'
    }`;
  }
  return `Today: ${present} present, ${late} late, ${onLeave} on leave.\n${
    mine?.check_in_at
      ? `Your check-in was recorded at ${new Date(mine.check_in_at).toLocaleTimeString(
          'en-GB',
          { hour: '2-digit', minute: '2-digit' }
        )}.`
      : 'You have not checked in yet today.'
  }`;
}

function leaveAnswer(state: DemoState, locale: string): string {
  const profile = state.profile;
  const pending = state.leaves.filter((leave) => leave.status === 'pending');
  const balance = profile.leave_balance ?? 0;
  const entitlement = annualLeaveEntitlement(
    profile.hire_date,
    new Date().toISOString().slice(0, 10)
  );
  if (isAr(locale)) {
    return `رصيد الإجازة السنوية: ${balance} يومًا (استحقاق هذا العام ${entitlement}).\nطلبات قيد الانتظار: ${pending.length}.${
      state.role === 'manager'
        ? `\nأحدث طلب: ${pending[0] ? nameOf(state, pending[0].employee_id) : 'لا يوجد'}.`
        : ''
    }`;
  }
  return `Annual leave balance: ${balance} day(s) (this year's entitlement: ${entitlement}).\nPending requests: ${pending.length}.${
    state.role === 'manager'
      ? `\nMost recent request: ${
          pending[0] ? nameOf(state, pending[0].employee_id) : 'none'
        }.`
      : ''
  }`;
}

function contractAnswer(state: DemoState, locale: string): string {
  const mine = state.contracts.filter(
    (contract) => contract.employee_id === state.profile.id
  );
  if (state.role === 'manager') {
    const soon = state.contracts
      .filter(
        (contract) =>
          contract.status === 'active' &&
          contract.end_date !== null &&
          contract.end_date <= new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
      )
      .sort((a, b) => (a.end_date ?? '').localeCompare(b.end_date ?? ''));
    if (isAr(locale)) {
      return `عقود تنتهي خلال 90 يومًا: ${soon.length}.${
        soon[0]
          ? `\nالأقرب: ${nameOf(state, soon[0].employee_id)} — ${soon[0].end_date}.`
          : ''
      }`;
    }
    return `Contracts ending within 90 days: ${soon.length}.${
      soon[0]
        ? `\nMost urgent: ${nameOf(state, soon[0].employee_id)} — ${soon[0].end_date}.`
        : ''
    }`;
  }
  const current = mine[0];
  if (!current) {
    return isAr(locale) ? 'لا يوجد عقد مسجل.' : 'No contract is on file.';
  }
  return isAr(locale)
    ? `عقدك ${current.type === 'fixed' ? 'محدد المدة' : 'غير محدد المدة'}، ينتهي ${
        current.end_date ?? 'بدون تاريخ'
      }.`
    : `Your contract is ${
        current.type === 'fixed' ? 'fixed-term' : 'open-ended'
      } and ends ${current.end_date ?? 'with no date'}.`;
}

function lawAnswer(locale: string): string {
  const sick = LABOR_LAW.sickLeaveTiers
    .map((tier) => `${tier.days}d @ ${Math.round(tier.payRate * 100)}%`)
    .join(' → ');
  if (isAr(locale)) {
    return `ملخص افتراضي: ${LABOR_LAW.workingHoursPerDay} ساعات/يوم و${LABOR_LAW.workingHoursPerWeek} ساعة/أسبوع (رمضان ${LABOR_LAW.ramadanHoursPerDay}/${LABOR_LAW.ramadanHoursPerWeek}).\nالإجازة السنوية ${LABOR_LAW.annualLeaveDays} يومًا، و${LABOR_LAW.seniorAnnualLeaveDays} بعد ${LABOR_LAW.seniorLeaveAfterYears} سنوات.\nالمرضية: ${sick}.\nالعمل الإضافي ${Math.round(
      LABOR_LAW.overtimeMultiplier * 100
    )}%.\n${LABOR_LAW_DISCLAIMER}`;
  }
  return `Default summary: ${LABOR_LAW.workingHoursPerDay}h/day and ${LABOR_LAW.workingHoursPerWeek}h/week (Ramadan ${LABOR_LAW.ramadanHoursPerDay}/${LABOR_LAW.ramadanHoursPerWeek}).\nAnnual leave ${LABOR_LAW.annualLeaveDays} days, rising to ${LABOR_LAW.seniorAnnualLeaveDays} after ${LABOR_LAW.seniorLeaveAfterYears} years.\nSick leave: ${sick}.\nOvertime: ${Math.round(
    LABOR_LAW.overtimeMultiplier * 100
  )}%.\n${LABOR_LAW_DISCLAIMER}`;
}

function payrollAnswer(state: DemoState, locale: string): string {
  const mine = state.payslips
    .filter((payslip) => payslip.employee_id === state.profile.id)
    .sort((a, b) => b.period_month.localeCompare(a.period_month));
  const current = mine[0];
  if (state.role === 'manager') {
    const total = state.payslips
      .filter((payslip) => payslip.status === 'paid')
      .reduce((sum, payslip) => sum + (payslip.net ?? 0), 0);
    return isAr(locale)
      ? `عدد كشوف الرواتب: ${state.payslips.length}. إجمالي المدفوع: ${total.toFixed(
          2
        )} ر.س.`
      : `Payslip rows: ${state.payslips.length}. Total paid: SAR ${total.toFixed(
          2
        )}.`;
  }
  if (!current) {
    return isAr(locale) ? 'لا يوجد كشف راتب بعد.' : 'No payslip yet.';
  }
  return isAr(locale)
    ? `أحدث كشف: ${current.period_month.slice(0, 7)}، الصافي ${Number(
        current.net ?? 0
      ).toFixed(2)} ر.س (${current.status}).`
    : `Latest payslip: ${current.period_month.slice(0, 7)}, net SAR ${Number(
        current.net ?? 0
      ).toFixed(2)} (${current.status}).`;
}

function shiftAnswer(state: DemoState, locale: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const assignment = assignmentOnDate(state.profile.id, today, state.assignments);
  const shift = assignment
    ? state.shifts.find((candidate) => candidate.id === assignment.shift_id)
    : null;
  const leave = approvedLeaveOnDate(state.profile.id, today, state.leaves);
  if (isAr(locale)) {
    if (leave) return 'أنت في إجازة معتمدة اليوم.';
    return shift
      ? `دوامك اليوم: ${shift.name} (${shiftTimeLabel(shift)}).`
      : 'لا يوجد دوام مجدول اليوم.';
  }
  if (leave) return 'You are on approved leave today.';
  return shift
    ? `Your shift today: ${shift.name} (${shiftTimeLabel(shift)}).`
    : 'No shift is scheduled today.';
}

export function localHumainAnswer(
  question: string,
  state: DemoState,
  locale: string
): string {
  const q = question.trim().toLowerCase();
  if (!q) {
    return isAr(locale) ? 'اسألني عن الحضور أو الإجازات أو الرواتب.' : 'Ask me about attendance, leave or payroll.';
  }

  if (/(leave|vacation|إجاز|اجاز|رصيد)/i.test(q)) return leaveAnswer(state, locale);
  if (/(contract|renew|عقد|تجديد)/i.test(q)) return contractAnswer(state, locale);
  if (/(law|overtime|sick|notice|قانون|إضافي|اضافي|مرض|إنذار|انذار)/i.test(q)) {
    return lawAnswer(locale);
  }
  if (/(pay|salary|payslip|راتب|كشف)/i.test(q)) return payrollAnswer(state, locale);
  if (/(shift|schedule|دوام|مناوب|وردية)/i.test(q)) return shiftAnswer(state, locale);
  if (/(attendance|present|late|حضور|متأخر|تأخير)/i.test(q)) {
    return todaySummary(state, locale);
  }

  return `${todaySummary(state, locale)}\n\n${deliverySummary(state, locale)}`;
}
