/**
 * Saudi Labor Law defaults (ATTENDAI_SPEC.md Section 7).
 *
 * Every value lives here rather than inside a formula: a company
 * policy change or a regulatory update should be a one-line edit,
 * not a hunt through payroll, leave and contract code.
 *
 * These are safe defaults, not legal advice. The UI shows the
 * disclaimer in `LABOR_LAW_DISCLAIMER`.
 */
export interface SickLeaveTier {
  /** Consecutive days covered by this tier. */
  days: number;
  /** Fraction of the daily wage paid in the tier. */
  payRate: number;
}

export interface ResignationReductionTier {
  /** Service years at or above this value get the reduction. */
  fromYears: number;
  /** Fraction of the full award paid on resignation. */
  payRate: number;
}

export interface LaborLawConfig {
  workingHoursPerDay: number;
  workingHoursPerWeek: number;
  ramadanHoursPerDay: number;
  ramadanHoursPerWeek: number;
  weekendDays: number[];
  overtimeMultiplier: number;
  annualLeaveDays: number;
  seniorAnnualLeaveDays: number;
  seniorLeaveAfterYears: number;
  sickLeaveTiers: SickLeaveTier[];
  probationMaxDays: number;
  probationExtendedMaxDays: number;
  endOfService: {
    firstFiveYearsHalfMonths: number;
    afterFiveYearsMonths: number;
    resignationReductionTiers: ResignationReductionTier[];
  };
  noticeDaysEmployer: number;
  noticeDaysEmployee: number;
  publicHolidays: string[];
}

export const LABOR_LAW: LaborLawConfig = {
  workingHoursPerDay: 8,
  workingHoursPerWeek: 48,
  ramadanHoursPerDay: 6,
  ramadanHoursPerWeek: 36,
  weekendDays: [5, 6], // Friday, Saturday
  overtimeMultiplier: 1.5,
  annualLeaveDays: 21,
  seniorAnnualLeaveDays: 30,
  seniorLeaveAfterYears: 5,
  sickLeaveTiers: [
    { days: 30, payRate: 1 },
    { days: 60, payRate: 0.75 },
    { days: 30, payRate: 0 },
  ],
  probationMaxDays: 90,
  probationExtendedMaxDays: 180,
  endOfService: {
    firstFiveYearsHalfMonths: 0.5,
    afterFiveYearsMonths: 1,
    // Saudi practice for an employee who resigns: no award below
    // two years, one third from two years, two thirds from five,
    // and the full award from ten.
    resignationReductionTiers: [
      { fromYears: 0, payRate: 0 },
      { fromYears: 2, payRate: 1 / 3 },
      { fromYears: 5, payRate: 2 / 3 },
      { fromYears: 10, payRate: 1 },
    ],
  },
  noticeDaysEmployer: 60,
  noticeDaysEmployee: 30,
  publicHolidays: [],
};

export const LABOR_LAW_DISCLAIMER =
  'Defaults reflect the Saudi Labor Law as commonly applied; verify against current regulations.';
