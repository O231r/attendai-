'use server';

/**
 * AI features server actions (AI Features Spec §0.1.1, §0.3).
 *
 * RLS already keeps non-managers out of these tables; the role check
 * here is defense in depth plus stable machine keys for the UI
 * (ATTENDAI_SPEC.md Section 8, bug #1).
 */
import { revalidatePath } from 'next/cache';
import { createServer } from '@/lib/supabase/server';
import {
  getCompany,
  getCompanyAiFlags,
  getCompanyAiSettings,
  getCompanyAttendanceRange,
  getCompanyBreaksRange,
  getCompanyBranches,
  getCompanyContracts,
  getCompanyEmployees,
  getCompanyLeaves,
  getCompanyPayslips,
  getMyProfile,
} from '@/lib/data/live.server';
import { isManagerRole, isUuid } from '@/lib/auth/routing';
import { todayInZone } from '@/lib/dates';
import { daysBefore } from '@/lib/analytics/attendance';
import { computePayroll, periodMonthFromInput } from '@/lib/payroll/calculate';
import { mergePayroll, type PayrollRow } from '@/lib/payroll/rows';
import { REPORT_KINDS, type ReportKind } from '@/lib/reports/build';
import type { AiFeatureCode, AiFlagStatus } from '@/lib/ai/rules';
import {
  AI_FEATURE_CODES,
  aiFeatureEnabled,
  thresholdsFor,
} from '@/lib/ai/rules';
import type {
  ReportSummary,
  ReportSummaryNote,
} from '@/lib/ai/report-summary';
import {
  computeReportAggregates,
  generateReportSummary,
} from '@/lib/ai/report-summary';
import type {
  ContractExtractField,
  ContractExtraction,
  ContractExtractionNote,
} from '@/lib/ai/contract-extraction';
import {
  generateContractExtraction,
  lowConfidenceFields,
} from '@/lib/ai/contract-extraction';
import { planLocationRiskSweep } from '@/lib/ai/location-risk';

const REVIEW_STATUSES: AiFlagStatus[] = ['reviewed', 'dismissed', 'confirmed'];

export async function reviewAiFlagAction(input: {
  flagId: string;
  status: AiFlagStatus;
  note?: string | null;
}) {
  if (!isUuid(input.flagId)) throw new Error('invalid_id');
  if (!REVIEW_STATUSES.includes(input.status)) {
    throw new Error('invalid_status');
  }
  const profile = await getMyProfile();
  if (!profile?.company_id || !isManagerRole(profile.role)) {
    throw new Error('forbidden');
  }

  const supabase = await createServer();
  const { error } = await supabase
    .from('ai_flags')
    .update({
      status: input.status,
      reviewed_by: profile.id,
      reviewed_at: new Date().toISOString(),
      reviewer_note: input.note?.trim() ? input.note.trim() : null,
    })
    .eq('id', input.flagId)
    .eq('company_id', profile.company_id)
    .eq('status', 'open');
  if (error) throw new Error(error.message);
  revalidatePath('/ai');
}

export async function setAiFeatureAction(input: {
  feature: AiFeatureCode;
  enabled: boolean;
}) {
  if (!AI_FEATURE_CODES.includes(input.feature)) {
    throw new Error('invalid_feature');
  }
  const profile = await getMyProfile();
  if (!profile?.company_id || !isManagerRole(profile.role)) {
    throw new Error('forbidden');
  }

  const supabase = await createServer();
  const { error } = await supabase.from('ai_settings').upsert({
    company_id: profile.company_id,
    feature_code: input.feature,
    enabled: input.enabled,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  revalidatePath('/ai');
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isLanguage(value: unknown): value is 'ar' | 'en' {
  return value === 'ar' || value === 'en';
}

/**
 * Live Mode F3 (AI Features Spec F3).
 *
 * The manager sees aggregates on screen, but the numbers are recomputed
 * here from stored rows: a client cannot steer a summary into another
 * company's data, and §0.1.4 scopes AI output server-side.
 */
export async function reportSummaryAction(input: {
  kind: string;
  from: string;
  to: string;
  language: string;
  employeeId?: string | null;
}): Promise<{ summary: ReportSummary | null; note: ReportSummaryNote }> {
  const kind = input.kind as ReportKind;
  if (!REPORT_KINDS.includes(kind)) throw new Error('invalid_kind');
  if (!isIsoDate(input.from) || !isIsoDate(input.to) || input.from > input.to) {
    throw new Error('invalid_range');
  }
  if (!isLanguage(input.language)) throw new Error('invalid_language');
  if (input.employeeId && !isUuid(input.employeeId)) throw new Error('invalid_id');

  const profile = await getMyProfile();
  if (!profile?.company_id || !isManagerRole(profile.role)) {
    throw new Error('forbidden');
  }

  const settings = await getCompanyAiSettings(profile.company_id);
  if (!aiFeatureEnabled(settings, 'F3')) {
    return { summary: null, note: 'disabled' };
  }

  const today = todayInZone();
  const windowDays =
    Math.round(
      (new Date(`${input.to}T00:00:00Z`).getTime() -
        new Date(`${input.from}T00:00:00Z`).getTime()) /
        86400000
    ) + 1;
  const previousFrom = daysBefore(input.from, windowDays);
  const logsTo = input.to < today ? input.to : today;

  const [company, employees, logs, leaves, breaks, contracts] =
    await Promise.all([
      getCompany(profile.company_id),
      getCompanyEmployees(profile.company_id),
      getCompanyAttendanceRange(profile.company_id, previousFrom, logsTo),
      getCompanyLeaves(profile.company_id),
      getCompanyBreaksRange(profile.company_id, previousFrom, input.to),
      getCompanyContracts(profile.company_id),
    ]);

  const scoped = input.employeeId
    ? employees.filter((employee) => employee.id === input.employeeId)
    : employees;
  const weekendDays = company?.weekend_days ?? [5, 6];

  let payroll: PayrollRow[] = [];
  if (kind === 'payroll') {
    const periodMonth = periodMonthFromInput(input.from);
    const payslips = await getCompanyPayslips(
      profile.company_id,
      periodMonth,
      periodMonth
    );
    payroll = mergePayroll(
      computePayroll(scoped, logs, leaves, {
        periodMonth,
        todayIso: today,
        weekendDays,
      }),
      payslips,
      (id) => employees.find((employee) => employee.id === id)?.full_name
    );
  }

  const aggregates = computeReportAggregates({
    kind,
    employees: scoped,
    logs,
    leaves,
    breaks,
    contracts,
    payroll,
    from: input.from,
    to: input.to,
    todayIso: today,
    weekendDays,
    thresholds: thresholdsFor(settings, 'F3'),
  });

  const result = await generateReportSummary(aggregates, {
    id: crypto.randomUUID(),
    companyId: profile.company_id,
    userId: profile.id,
    role: profile.role,
    language: input.language,
  });

  const supabase = await createServer();
  const { error } = await supabase
    .from('ai_audit_log')
    .insert({ ...result.audit });
  if (error) throw new Error(error.message);
  // The attempt is listed on the same screen that made it.
  revalidatePath('/ai');

  return { summary: result.summary, note: result.note };
}

/**
 * Live Mode F2 (AI Features Spec F2).
 *
 * An employee's own session can neither read the company thresholds nor
 * write the review queue — both are manager-only under RLS — so Live
 * Mode scores on demand instead of at the tap: the same rules Local
 * Mode applies to a check-in run here over the stored check-ins of the
 * last `days` days, and only what a person should look at is queued.
 * No attendance record is created or changed.
 */
export async function assessLocationRiskAction(days = 14): Promise<{
  scored: number;
  flagged: number;
}> {
  const window = Math.min(Math.max(Math.round(days) || 14, 1), 90);
  const profile = await getMyProfile();
  if (!profile?.company_id || !isManagerRole(profile.role)) {
    throw new Error('forbidden');
  }

  const settings = await getCompanyAiSettings(profile.company_id);
  if (!aiFeatureEnabled(settings, 'F2')) return { scored: 0, flagged: 0 };

  const today = todayInZone();
  const from = daysBefore(today, window - 1);
  const [branches, logs, flags] = await Promise.all([
    getCompanyBranches(profile.company_id),
    getCompanyAttendanceRange(profile.company_id, from, today),
    getCompanyAiFlags(profile.company_id),
  ]);

  const plan = planLocationRiskSweep({
    companyId: profile.company_id,
    logs,
    branches,
    settings,
    existingFlags: flags,
    idFor: () => crypto.randomUUID(),
    nowIso: new Date().toISOString(),
  });

  const supabase = await createServer();
  if (plan.audits.length > 0) {
    const { error } = await supabase.from('ai_audit_log').insert(plan.audits);
    if (error) throw new Error(error.message);
  }
  if (plan.flags.length > 0) {
    const { error } = await supabase.from('ai_flags').insert(plan.flags);
    if (error) throw new Error(error.message);
  }
  revalidatePath('/ai');

  return { scored: plan.scored, flagged: plan.flags.length };
}

/**
 * Live Mode F4 (AI Features Spec F4).
 *
 * The document text is what the browser already has — this action adds
 * the parts only the server can add: the company's own thresholds, the
 * session's role (salary is hr_admin only, §0.1.4) and the audit row.
 * Saving the contract is a separate call, made only after HR confirms.
 */
export async function contractExtractionAction(input: {
  documentText: string;
  language: string;
}): Promise<{
  extraction: ContractExtraction | null;
  source: 'ai' | 'rules' | null;
  model: string;
  note: ContractExtractionNote;
  lowConfidence: ContractExtractField[];
}> {
  if (!isLanguage(input.language)) throw new Error('invalid_language');
  const documentText = String(input.documentText ?? '').slice(0, 200_000);

  const profile = await getMyProfile();
  if (!profile?.company_id || !isManagerRole(profile.role)) {
    throw new Error('forbidden');
  }

  const settings = await getCompanyAiSettings(profile.company_id);
  if (!aiFeatureEnabled(settings, 'F4')) {
    return {
      extraction: null,
      source: null,
      model: 'rules',
      note: 'disabled',
      lowConfidence: [],
    };
  }

  const result = await generateContractExtraction(documentText, {
    id: crypto.randomUUID(),
    companyId: profile.company_id,
    userId: profile.id,
    role: profile.role,
    language: input.language,
    includeSalary: profile.role === 'owner',
    thresholds: thresholdsFor(settings, 'F4'),
  });

  const supabase = await createServer();
  const { error } = await supabase
    .from('ai_audit_log')
    .insert({ ...result.audit });
  if (error) throw new Error(error.message);

  return {
    extraction: result.extraction,
    source: result.source,
    model: result.model,
    note: result.note,
    lowConfidence: result.extraction
      ? lowConfidenceFields(result.extraction, thresholdsFor(settings, 'F4'))
      : [],
  };
}
