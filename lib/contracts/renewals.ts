/**
 * Contract-renewal alert planning (FR-8.2).
 *
 * The nightly cron needs to know two things without touching a
 * database: which contracts have crossed a threshold, and which
 * alerts were already sent. The latter is a stable dedupe key, so a
 * cron that runs twice (or a retry after a timeout) cannot spam the
 * same manager four times.
 */
import type { Contract } from '@/lib/supabase/types';
import { renewalAlertLevel } from './rules';
import { daysBetweenIso } from './rules';

export interface RenewalAlertPlan {
  contract: Contract;
  threshold: 90 | 60 | 30 | 7;
  daysLeft: number;
  dedupeKey: string;
}

export function contractRenewalKey(
  contractId: string,
  threshold: number
): string {
  return `contract-renewal:${contractId}:${threshold}`;
}

export function planContractRenewals(
  contracts: Contract[],
  todayIso: string
): RenewalAlertPlan[] {
  return contracts.flatMap((contract) => {
    const threshold = renewalAlertLevel(contract, todayIso);
    if (threshold === null) return [];
    return [
      {
        contract,
        threshold,
        daysLeft: daysBetweenIso(todayIso, contract.end_date ?? todayIso),
        dedupeKey: contractRenewalKey(contract.id, threshold),
      },
    ];
  });
}

export function unnotifiedRenewals(
  plans: RenewalAlertPlan[],
  existingKeys: Iterable<string>
): RenewalAlertPlan[] {
  const seen = new Set(existingKeys);
  return plans.filter((plan) => !seen.has(plan.dedupeKey));
}

/** A date N days before an ISO date, for the cron query window. */
export function isoDaysAhead(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
