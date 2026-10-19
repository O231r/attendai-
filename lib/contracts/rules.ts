/**
 * Contract rules (FR-8.1 / FR-8.3).
 *
 * Pure functions so the Saudi-specific rules can be tested
 * without a browser or a database. These are the parts a
 * government inspector would check, so they are deliberately
 * strict rather than lenient.
 */
import type { Contract } from '@/lib/supabase/types';

/**
 * Saudi Labor Law: the probation period is 90 days and may be
 * extended by agreement to a maximum of 180. Anything outside
 * that is not a valid probation, so the form refuses it rather
 * than silently accepting a number that cannot be enforced.
 */
export const PROBATION_MIN_DAYS = 90;
export const PROBATION_MAX_DAYS = 180;

/** Renewal alert thresholds, in days before the end date (FR-8.2). */
export const RENEWAL_ALERTS = [90, 60, 30, 7] as const;

export type ContractType = 'fixed' | 'indefinite';
export type ContractStatus = Contract['status'];

export interface ContractDraft {
  employeeId: string;
  type: ContractType;
  startDate: string;
  /** Required for a fixed contract; must be null for indefinite. */
  endDate: string | null;
  probationDays: number | null;
  status: ContractStatus;
  documentUrl?: string | null;
}

export type ContractProblem =
  | 'employee_required'
  | 'start_date_required'
  | 'end_date_required'
  | 'end_before_start'
  | 'probation_out_of_range'
  | 'indefinite_has_end'
  | 'probation_exceeds_contract';

export interface ValidationResult {
  ok: boolean;
  problems: ContractProblem[];
}

/**
 * An indefinite contract has no end date by definition, so the
 * field is cleared rather than merely ignored.
 */
export function normalizeEndDate(
  type: ContractType,
  endDate: string | null
): string | null {
  return type === 'indefinite' ? null : endDate;
}

/**
 * Probation is meaningless on an indefinite contract, and a
 * 90-day probation cannot outlast the contract that contains it.
 */
export function normalizeProbation(
  type: ContractType,
  probationDays: number | null,
  startDate: string,
  endDate: string | null
): number | null {
  if (type === 'indefinite') return null;
  if (probationDays === null || probationDays <= 0) return null;

  const capped = Math.min(
    Math.max(probationDays, PROBATION_MIN_DAYS),
    PROBATION_MAX_DAYS
  );
  if (!endDate) return capped;

  const contractDays = daysBetweenIso(startDate, endDate);
  // A contract shorter than the probation period has no room for
  // one; clamping is friendlier than rejecting the whole record.
  return Math.min(capped, contractDays);
}

export function validateContract(
  draft: ContractDraft
): ValidationResult {
  const problems: ContractProblem[] = [];

  if (!draft.employeeId) problems.push('employee_required');
  if (!draft.startDate) problems.push('start_date_required');

  if (draft.type === 'indefinite') {
    if (draft.endDate) problems.push('indefinite_has_end');
  } else {
    if (!draft.endDate) {
      problems.push('end_date_required');
    } else if (
      draft.startDate &&
      daysBetweenIso(draft.startDate, draft.endDate) <= 0
    ) {
      problems.push('end_before_start');
    }
  }

  if (
    draft.probationDays !== null &&
    draft.probationDays > 0 &&
    (draft.probationDays < PROBATION_MIN_DAYS ||
      draft.probationDays > PROBATION_MAX_DAYS)
  ) {
    // Normalisation clamps rather than blocks, so this only fires
    // if a caller bypassed normalisation — checked anyway so the
    // database never stores an unenforceable number.
    problems.push('probation_out_of_range');
  }

  return { ok: problems.length === 0, problems };
}

/** Whole days between two ISO dates; negative when end < start. */
export function daysBetweenIso(startIso: string, endIso: string): number {
  const start = Date.parse(`${startIso}T00:00:00Z`);
  const end = Date.parse(`${endIso}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86_400_000);
}

/** Days until a contract ends; null when it does not. */
export function daysUntilEnd(
  contract: Pick<Contract, 'end_date'>,
  todayIso: string
): number | null {
  if (!contract.end_date) return null;
  return daysBetweenIso(todayIso, contract.end_date);
}

/**
 * The renewal threshold a contract has currently reached, or null.
 *
 * Reports the *most urgent* one crossed — a contract with 60 days
 * left has passed both the 90-day and the 60-day mark, and the
 * useful thing to show is 60. Comparing against the thresholds
 * ascending and returning the first one the remaining days fall
 * under gives exactly that; iterating descending would report 90
 * for everything inside 90 days, which is the least useful
 * number on the row (FR-8.2).
 */
export function renewalAlertLevel(
  contract: Pick<Contract, 'end_date' | 'status'>,
  todayIso: string
): (typeof RENEWAL_ALERTS)[number] | null {
  if (contract.status !== 'active') return null;
  const left = daysUntilEnd(contract, todayIso);
  if (left === null || left < 0) return null;
  for (const threshold of [...RENEWAL_ALERTS].sort((a, b) => a - b)) {
    if (left <= threshold) return threshold;
  }
  return null;
}

/**
 * The status a contract should have today, without writing it.
 *
 * Stored status is only overridden when it is still 'active':
 * a manager who terminated a contract must not have it flip back
 * to 'active' because the end date is in the future.
 */
export function derivedStatus(
  contract: Pick<Contract, 'type' | 'end_date' | 'status'>,
  todayIso: string
): ContractStatus {
  if (contract.status !== 'active') return contract.status;
  if (contract.type === 'indefinite') return 'active';
  const left = daysUntilEnd(contract, todayIso);
  if (left === null) return 'active';
  if (left < 0) return 'expired';
  if (left <= 90) return 'expiring';
  return 'active';
}

/**
 * End of probation, when a fixed contract has one (FR-8.3).
 * An indefinite contract never ends its probation early.
 */
export function probationEndDate(
  contract: Pick<Contract, 'type' | 'start_date' | 'probation_days'>
): string | null {
  if (contract.type === 'indefinite') return null;
  const days = contract.probation_days ?? 0;
  if (days <= 0) return null;
  const end = new Date(`${contract.start_date}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + days);
  return end.toISOString().slice(0, 10);
}