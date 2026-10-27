/**
 * Leave validation shared by the browser preview and the server
 * action (FR-5.1–5.4).
 *
 * The browser uses the same functions to show a helpful message
 * before submit; the server calls them again because a client can
 * always lie about its own request.
 */
import type { LeaveRequest } from '@/lib/supabase/types';
import { LABOR_LAW, sickLeavePay } from '@/lib/labor-law';

export type LeaveProblem =
  | 'invalid_dates'
  | 'invalid_days'
  | 'leave_overlap'
  | 'insufficient_balance'
  | 'sick_entitlement_exceeded';

export interface LeaveValidationResult {
  ok: boolean;
  problems: LeaveProblem[];
  /** Inclusive calendar days between the two dates. */
  computedDays: number;
}

const MS_PER_DAY = 86_400_000;

export function inclusiveDays(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00Z`);
  const b = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / MS_PER_DAY) + 1;
}

export function rangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export function overlappingLeave(
  input: {
    employeeId: string;
    startDate: string;
    endDate: string;
    leaves: LeaveRequest[];
    excludeId?: string | null;
  }
): LeaveRequest | null {
  return (
    input.leaves.find(
      (leave) =>
        leave.id !== input.excludeId &&
        leave.employee_id === input.employeeId &&
        (leave.status === 'pending' || leave.status === 'approved') &&
        rangesOverlap(
          input.startDate,
          input.endDate,
          leave.start_date,
          leave.end_date
        )
    ) ?? null
  );
}

/** Days already requested or approved for one leave type in a year. */
export function usedLeaveDays(
  leaves: LeaveRequest[],
  employeeId: string,
  type: LeaveRequest['type'],
  year: number,
  excludeId?: string | null
): number {
  return leaves
    .filter(
      (leave) =>
        leave.id !== excludeId &&
        leave.employee_id === employeeId &&
        leave.type === type &&
        (leave.status === 'pending' || leave.status === 'approved') &&
        Number(leave.start_date.slice(0, 4)) === year
    )
    .reduce((sum, leave) => sum + Number(leave.days || 0), 0);
}

export function reservedAnnualDays(
  leaves: LeaveRequest[],
  employeeId: string,
  year: number,
  excludeId?: string | null
): number {
  return leaves
    .filter(
      (leave) =>
        leave.id !== excludeId &&
        leave.employee_id === employeeId &&
        leave.type === 'annual' &&
        leave.status === 'pending' &&
        Number(leave.start_date.slice(0, 4)) === year
    )
    .reduce((sum, leave) => sum + Number(leave.days || 0), 0);
}

export function validateLeaveRequest(input: {
  employeeId: string;
  type: LeaveRequest['type'];
  startDate: string;
  endDate: string;
  days: number;
  balance: number | null;
  leaves: LeaveRequest[];
  excludeId?: string | null;
}): LeaveValidationResult {
  const problems: LeaveProblem[] = [];
  const computedDays = inclusiveDays(input.startDate, input.endDate);

  if (!input.startDate || !input.endDate || computedDays <= 0) {
    problems.push('invalid_dates');
  }
  if (!(input.days > 0) || input.days !== computedDays) {
    problems.push('invalid_days');
  }

  if (computedDays > 0) {
    if (
      overlappingLeave({
        employeeId: input.employeeId,
        startDate: input.startDate,
        endDate: input.endDate,
        leaves: input.leaves,
        excludeId: input.excludeId,
      })
    ) {
      problems.push('leave_overlap');
    }

    if (input.type === 'annual' && input.balance != null) {
      const reserved = reservedAnnualDays(
        input.leaves,
        input.employeeId,
        Number(input.startDate.slice(0, 4)),
        input.excludeId
      );
      if (computedDays + reserved > input.balance) {
        problems.push('insufficient_balance');
      }
    }

    if (input.type === 'sick') {
      const year = Number(input.startDate.slice(0, 4));
      const used = usedLeaveDays(
        input.leaves,
        input.employeeId,
        'sick',
        year,
        input.excludeId
      );
      const entitlement = LABOR_LAW.sickLeaveTiers.reduce(
        (sum, tier) => sum + tier.days,
        0
      );
      if (used + computedDays > entitlement) {
        problems.push('sick_entitlement_exceeded');
      }
    }
  }

  return {
    ok: problems.length === 0,
    problems: [...new Set(problems)],
    computedDays,
  };
}

/** Human-readable preview for the sick-leave card. */
export function sickLeavePreview(
  days: number,
  leaves: LeaveRequest[],
  employeeId: string,
  year: number,
  dailyWage: number = 0
) {
  const used = usedLeaveDays(leaves, employeeId, 'sick', year);
  return sickLeavePay(days, used, dailyWage);
}
