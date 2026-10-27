/**
 * Pure Saudi Labor Law helpers (ATTENDAI_SPEC.md Section 7).
 *
 * No database, browser or clock is required: callers pass dates and
 * amounts in, so every rule is testable. The UI imports these for
 * previews; server actions re-run the same rules before a write.
 */
import {
  LABOR_LAW,
  LABOR_LAW_DISCLAIMER,
  type LaborLawConfig,
  type SickLeaveTier,
} from './config';

export { LABOR_LAW, LABOR_LAW_DISCLAIMER };
export type { LaborLawConfig, SickLeaveTier };

const MS_PER_DAY = 86_400_000;

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function parseIso(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

export function addIsoDays(iso: string, days: number): string {
  const date = parseIso(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return isoDate(date);
}

/** Whole calendar days from `a` to `b`; negative when b is earlier. */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseIso(b).getTime() - parseIso(a).getTime()) / MS_PER_DAY);
}

/**
 * Full service years between two dates. Used for annual leave and
 * the end-of-service award; partial years are returned as a fraction
 * for the award, and ignored for the 5-year leave step.
 */
export function serviceYears(
  hireDate: string | null | undefined,
  asOf: string
): number {
  if (!hireDate) return 0;
  const days = daysBetween(hireDate, asOf);
  if (days <= 0) return 0;
  return days / 365.25;
}

export function completedServiceYears(
  hireDate: string | null | undefined,
  asOf: string
): number {
  return Math.floor(serviceYears(hireDate, asOf));
}

/** 21 days, or 30 after five consecutive years of service. */
export function annualLeaveEntitlement(
  hireDate: string | null | undefined,
  asOf: string
): number {
  if (!hireDate) return LABOR_LAW.annualLeaveDays;
  return completedServiceYears(hireDate, asOf) >= LABOR_LAW.seniorLeaveAfterYears
    ? LABOR_LAW.seniorAnnualLeaveDays
    : LABOR_LAW.annualLeaveDays;
}

/** Ramadan working hours are shorter for Muslim employees. */
export function isRamadan(
  iso: string,
  timezone: string = 'Asia/Riyadh'
): boolean {
  try {
    const month = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      month: 'numeric',
      timeZone: timezone,
    }).format(parseIso(iso));
    return Number(month) === 9;
  } catch {
    return false;
  }
}

export function workingHoursForDate(
  iso: string,
  options: { isMuslim?: boolean; timezone?: string; config?: LaborLawConfig } = {}
): { hoursPerDay: number; hoursPerWeek: number; ramadan: boolean } {
  const config = options.config ?? LABOR_LAW;
  const ramadan =
    (options.isMuslim ?? true) && isRamadan(iso, options.timezone);
  return ramadan
    ? {
        hoursPerDay: config.ramadanHoursPerDay,
        hoursPerWeek: config.ramadanHoursPerWeek,
        ramadan: true,
      }
    : {
        hoursPerDay: config.workingHoursPerDay,
        hoursPerWeek: config.workingHoursPerWeek,
        ramadan: false,
      };
}

/** Overtime = hourly wage x hours x the configured multiplier. */
export function overtimePay(
  hourlyWage: number,
  hours: number,
  multiplier: number = LABOR_LAW.overtimeMultiplier
): number {
  if (!(hourlyWage > 0) || !(hours > 0)) return 0;
  return round2(hourlyWage * hours * multiplier);
}

export interface SickLeaveSegment {
  tier: number;
  days: number;
  payRate: number;
  amount: number;
}

export interface SickLeavePay {
  segments: SickLeaveSegment[];
  /** Days in the request beyond the 120-day annual entitlement. */
  excessDays: number;
  /** Paid days after weighting (30 full + 45 at 75%). */
  weightedPayDays: number;
  /** Pay for the requested days, given a daily wage. */
  amount: number;
}

/**
 * Apply the sick-leave tiers to new days, taking days already used
 * in the leave year into account:
 *
 *   30 full pay -> 60 at 75% -> 30 unpaid
 *
 * The result is a set of segments so a payslip or leave card can
 * explain which days are paid at which rate rather than showing one
 * opaque number.
 */
export function sickLeavePay(
  requestedDays: number,
  alreadyUsedDays: number = 0,
  dailyWage: number = 0,
  config: LaborLawConfig = LABOR_LAW
): SickLeavePay {
  const totalDays = Math.max(0, requestedDays);
  let cursor = Math.max(0, alreadyUsedDays);
  let remaining = totalDays;
  const segments: SickLeaveSegment[] = [];

  config.sickLeaveTiers.forEach((tier, index) => {
    if (remaining <= 0) return;
    const tierStart = config.sickLeaveTiers
      .slice(0, index)
      .reduce((sum, item) => sum + item.days, 0);
    const tierEnd = tierStart + tier.days;
    const usable = Math.max(0, tierEnd - Math.max(cursor, tierStart));
    const days = Math.min(remaining, usable);
    if (days <= 0) return;
    segments.push({
      tier: index,
      days,
      payRate: tier.payRate,
      amount: round2(days * dailyWage * tier.payRate),
    });
    remaining -= days;
    cursor += days;
  });

  const weightedPayDays = round2(
    segments.reduce((sum, segment) => sum + segment.days * segment.payRate, 0)
  );
  const amount = round2(
    segments.reduce((sum, segment) => sum + segment.amount, 0)
  );

  return {
    segments,
    excessDays: Math.max(0, remaining),
    weightedPayDays,
    amount,
  };
}

/**
 * End-of-service award:
 *   half a month per year for the first five years,
 *   one month per year after that.
 *
 * A resignation reduces the award according to the configured
 * tiers; termination by the employer pays the full amount.
 */
export function endOfServiceAward(input: {
  monthlyWage: number;
  years: number;
  initiatedBy?: 'employer' | 'employee';
}): { fullAward: number; reduction: number; payable: number } {
  const years = Math.max(0, input.years);
  const first = Math.min(years, 5);
  const after = Math.max(0, years - 5);
  const fullAward = round2(
    input.monthlyWage *
      (first * LABOR_LAW.endOfService.firstFiveYearsHalfMonths +
        after * LABOR_LAW.endOfService.afterFiveYearsMonths)
  );

  if ((input.initiatedBy ?? 'employer') === 'employer') {
    return { fullAward, reduction: 0, payable: fullAward };
  }

  const reductionTier = [...LABOR_LAW.endOfService.resignationReductionTiers]
    .sort((a, b) => b.fromYears - a.fromYears)
    .find((tier) => years >= tier.fromYears);
  const rate = reductionTier?.payRate ?? 0;
  return {
    fullAward,
    reduction: round2(fullAward * (1 - rate)),
    payable: round2(fullAward * rate),
  };
}

export function noticePeriodDays(initiatedBy: 'employer' | 'employee'): number {
  return initiatedBy === 'employee'
    ? LABOR_LAW.noticeDaysEmployee
    : LABOR_LAW.noticeDaysEmployer;
}

export function isPublicHoliday(
  iso: string,
  config: LaborLawConfig = LABOR_LAW
): boolean {
  return config.publicHolidays.includes(iso);
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
