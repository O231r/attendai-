import type { AiFlagRow, AiSettingRow, Json } from '@/lib/supabase/types';

/**
 * AI feature codes from the AI Features Spec (Phase 1 & 2).
 * Pure module: no React, no browser — runs in tests and the demo store.
 */
export const AI_FEATURE_CODES = [
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
] as const;

export type AiFeatureCode = (typeof AI_FEATURE_CODES)[number];

export type AiSeverity = 'low' | 'medium' | 'high';
export type AiFlagStatus = 'open' | 'reviewed' | 'dismissed' | 'confirmed';
export type AiAuditStatus = 'ok' | 'error' | 'fallback';

export type AiThresholds = Record<string, number | string | boolean>;

/** Spec §0.3: ai_settings holds per-company thresholds. Defaults here
 *  are the single source of truth; stored JSON only overrides keys. */
const DEFAULT_THRESHOLDS: Record<AiFeatureCode, AiThresholds> = {
  F1: { high_threshold: 0.85, low_threshold: 0.6, max_attempts: 3 },
  F2: {
    speed_limit_kmh: 140,
    identical_coord_days: 5,
    edge_distance_m: 15,
    accuracy_suspect_m: 50,
    risk_threshold: 60,
  },
  F3: {
    attendance_target_pct: 90,
    late_avg_target_minutes: 15,
    break_max_minutes: 60,
    overtime_share_max_pct: 10,
    renewal_alert_days: 90,
  },
  F4: { low_confidence: 0.7, renewal_alert_days: '90,60,30' },
  F5: {},
  F6: {
    window_days: 60,
    lateness_weekday_share: 0.6,
    trend_weeks: 3,
    break_minutes: 60,
    absence_adjacency_multiplier: 1.5,
    cooldown_days: 14,
  },
  F7: { min_coverage_ratio: 0.6 },
  F8: {},
};

export function defaultThresholds(feature: AiFeatureCode): AiThresholds {
  return { ...DEFAULT_THRESHOLDS[feature] };
}

export function defaultAiSettings(companyId: string): AiSettingRow[] {
  return AI_FEATURE_CODES.map((feature_code) => ({
    company_id: companyId,
    feature_code,
    enabled: true,
    thresholds_json: DEFAULT_THRESHOLDS[feature_code] as Json,
    model_name: 'rules',
    language_default: 'ar' as const,
    updated_at: new Date().toISOString(),
  }));
}

export function aiSettingFor(
  settings: AiSettingRow[],
  feature: AiFeatureCode
): AiSettingRow | undefined {
  return settings.find((s) => s.feature_code === feature);
}

export function aiFeatureEnabled(
  settings: AiSettingRow[],
  feature: AiFeatureCode
): boolean {
  return aiSettingFor(settings, feature)?.enabled ?? true;
}

export function thresholdsFor(
  settings: AiSettingRow[],
  feature: AiFeatureCode
): AiThresholds {
  const stored = aiSettingFor(settings, feature)?.thresholds_json;
  const extra =
    stored && typeof stored === 'object' && !Array.isArray(stored)
      ? (stored as Record<string, AiThresholds[string]>)
      : {};
  return { ...DEFAULT_THRESHOLDS[feature], ...extra };
}

export interface BuildFlagInput {
  id: string;
  companyId: string;
  employeeId?: string | null;
  feature: AiFeatureCode;
  flagType: string;
  severity?: AiSeverity;
  reasonText: string;
  evidence?: Json;
  nowIso?: string;
}

export function buildAiFlag(input: BuildFlagInput): AiFlagRow {
  return {
    id: input.id,
    company_id: input.companyId,
    employee_id: input.employeeId ?? null,
    feature_code: input.feature,
    flag_type: input.flagType,
    severity: input.severity ?? 'medium',
    reason_text: input.reasonText,
    evidence_json: input.evidence ?? {},
    status: 'open',
    reviewed_by: null,
    reviewed_at: null,
    reviewer_note: null,
    created_at: input.nowIso ?? new Date().toISOString(),
  };
}

/**
 * Spec §0.1.1: AI never decides — a human reviews. Only open flags
 * transition; reviewed rows are immutable history.
 */
export function reviewAiFlag(
  flag: AiFlagRow,
  review: {
    status: Exclude<AiFlagStatus, 'open'>;
    note?: string | null;
    reviewerId: string;
    nowIso?: string;
  }
): AiFlagRow {
  if (flag.status !== 'open') return flag;
  return {
    ...flag,
    status: review.status,
    reviewed_by: review.reviewerId,
    reviewed_at: review.nowIso ?? new Date().toISOString(),
    reviewer_note: review.note?.trim() ? review.note.trim() : null,
  };
}

/**
 * Spec F6 acceptance: dismissed patterns are not re-flagged during a
 * configurable cooldown.
 */
export function isDismissedRecently(
  flags: AiFlagRow[],
  employeeId: string,
  flagType: string,
  cooldownDays: number,
  todayIso: string
): boolean {
  const cutoff = new Date(
    new Date(todayIso).getTime() - cooldownDays * 24 * 60 * 60 * 1000
  ).toISOString();
  return flags.some(
    (f) =>
      f.employee_id === employeeId &&
      f.flag_type === flagType &&
      f.status === 'dismissed' &&
      (f.reviewed_at ?? f.created_at) >= cutoff
  );
}

/**
 * Spec §0.1.4: flags are for managers/HR only, never peers. In this
 * app the company `owner` plays the hr_admin role.
 */
export function canReviewAiFlags(role: string | null | undefined): boolean {
  return role === 'manager' || role === 'owner';
}
