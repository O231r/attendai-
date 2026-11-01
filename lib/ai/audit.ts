import type { AiAuditRow } from '@/lib/supabase/types';
import type { AiAuditStatus, AiFeatureCode } from '@/lib/ai/rules';

/**
 * Spec §0.1.5: every AI call is logged. Summaries are capped because
 * §0.4 forbids shipping more personal data into logs than needed —
 * callers pass IDs and aggregate wording, never raw payloads.
 */

const SUMMARY_MAX = 300;

export interface BuildAuditInput {
  id: string;
  companyId: string;
  feature: AiFeatureCode;
  userId?: string | null;
  role?: string | null;
  inputSummary?: string | null;
  outputSummary?: string | null;
  modelUsed?: string | null;
  latencyMs?: number | null;
  costEstimate?: number | null;
  status?: AiAuditStatus;
  occurredAt?: string;
}

function cap(value: string | null | undefined): string | null {
  if (value == null) return null;
  return value.length > SUMMARY_MAX ? `${value.slice(0, SUMMARY_MAX)}…` : value;
}

export function buildAiAuditEntry(input: BuildAuditInput): AiAuditRow {
  return {
    id: input.id,
    company_id: input.companyId,
    occurred_at: input.occurredAt ?? new Date().toISOString(),
    feature_code: input.feature,
    user_id: input.userId ?? null,
    role: input.role ?? null,
    input_summary: cap(input.inputSummary),
    output_summary: cap(input.outputSummary),
    model_used: input.modelUsed ?? null,
    latency_ms: input.latencyMs ?? null,
    cost_estimate: input.costEstimate ?? null,
    status: input.status ?? 'ok',
  };
}

/** Keep the log bounded; the demo store persists everything in localStorage. */
export const AI_AUDIT_LIMIT = 500;

export function trimAuditLog(entries: AiAuditRow[]): AiAuditRow[] {
  return entries.slice(0, AI_AUDIT_LIMIT);
}
