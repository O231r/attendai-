import { beforeEach, describe, expect, it } from 'vitest';
import {
  AI_FEATURE_CODES,
  aiFeatureEnabled,
  buildAiFlag,
  canReviewAiFlags,
  defaultAiSettings,
  defaultThresholds,
  isDismissedRecently,
  reviewAiFlag,
  thresholdsFor,
} from '@/lib/ai/rules';
import {
  buildAiAuditEntry,
  trimAuditLog,
  AI_AUDIT_LIMIT,
} from '@/lib/ai/audit';
import {
  clearAiCache,
  hasAiProvider,
  runAiJson,
  setActiveProvider,
} from '@/lib/ai/provider';
import {
  demoLogAiAudit,
  demoReviewAiFlag,
  demoSaveAiFlag,
  demoUpdateAiSetting,
  enterDemo,
  exitDemo,
  exportDemoState,
  getDemoState,
  importDemoState,
} from '@/lib/demo/store';

const COMPANY = '11111111-1111-4111-8111-111111111111';
const FLAG_ID = '22222222-2222-4222-8222-222222222222';
const REVIEWER = '33333333-3333-4333-8333-333333333333';

function flag(over: Partial<Parameters<typeof buildAiFlag>[0]> = {}) {
  return buildAiFlag({
    id: FLAG_ID,
    companyId: COMPANY,
    employeeId: '44444444-4444-4444-8444-444444444444',
    feature: 'F6',
    flagType: 'late_pattern',
    reasonText: 'Late on 4 of 5 Mondays',
    ...over,
  });
}

beforeEach(() => {
  exitDemo();
  setActiveProvider(null);
  clearAiCache();
});

describe('AI rules (spec §0.1, §0.3)', () => {
  it('covers every feature code F1-F8 with a default settings row', () => {
    const settings = defaultAiSettings(COMPANY);
    expect(settings.map((s) => s.feature_code)).toEqual([...AI_FEATURE_CODES]);
    for (const s of settings) {
      expect(s.company_id).toBe(COMPANY);
      expect(s.enabled).toBe(true);
      expect(s.language_default).toBe('ar');
      expect(s.model_name).toBe('rules');
    }
  });

  it('keeps thresholds overridable per key without losing defaults', () => {
    const settings = defaultAiSettings(COMPANY);
    settings[0].thresholds_json = { high_threshold: 0.95 };
    expect(thresholdsFor(settings, 'F1')).toEqual({
      ...defaultThresholds('F1'),
      high_threshold: 0.95,
    });
    expect(thresholdsFor(settings, 'F2')).toEqual(defaultThresholds('F2'));
  });

  it('treats a missing settings row as enabled', () => {
    expect(aiFeatureEnabled([], 'F4')).toBe(true);
    const settings = defaultAiSettings(COMPANY).map((s) =>
      s.feature_code === 'F4' ? { ...s, enabled: false } : s
    );
    expect(aiFeatureEnabled(settings, 'F4')).toBe(false);
    expect(aiFeatureEnabled(settings, 'F3')).toBe(true);
  });

  it('builds flags as open with neutral defaults', () => {
    const created = flag({ nowIso: '2026-11-01T08:00:00.000Z' });
    expect(created.status).toBe('open');
    expect(created.severity).toBe('medium');
    expect(created.evidence_json).toEqual({});
    expect(created.reviewed_by).toBeNull();
    expect(created.created_at).toBe('2026-11-01T08:00:00.000Z');
  });

  it('never re-decides a flag a human already reviewed (§0.1.1)', () => {
    const reviewed = reviewAiFlag(flag(), {
      status: 'dismissed',
      note: '  false positive  ',
      reviewerId: REVIEWER,
      nowIso: '2026-11-01T09:00:00.000Z',
    });
    expect(reviewed.status).toBe('dismissed');
    expect(reviewed.reviewer_note).toBe('false positive');
    expect(reviewed.reviewed_by).toBe(REVIEWER);
    const again = reviewAiFlag(reviewed, {
      status: 'confirmed',
      reviewerId: REVIEWER,
    });
    expect(again).toBe(reviewed);
  });

  it('applies the dismissal cooldown only to the same employee and type', () => {
    const dismissed = reviewAiFlag(flag(), {
      status: 'dismissed',
      reviewerId: REVIEWER,
      nowIso: '2026-11-01T09:00:00.000Z',
    });
    const flags = [dismissed];
    expect(
      isDismissedRecently(flags, dismissed.employee_id!, 'late_pattern', 14, '2026-11-10T00:00:00.000Z')
    ).toBe(true);
    expect(
      isDismissedRecently(flags, dismissed.employee_id!, 'late_pattern', 7, '2026-11-10T00:00:00.000Z')
    ).toBe(false);
    expect(
      isDismissedRecently(flags, dismissed.employee_id!, 'break_overrun', 14, '2026-11-10T00:00:00.000Z')
    ).toBe(false);
  });

  it('scopes review rights to managers and owners only (§0.1.4)', () => {
    expect(canReviewAiFlags('owner')).toBe(true);
    expect(canReviewAiFlags('manager')).toBe(true);
    expect(canReviewAiFlags('employee')).toBe(false);
    expect(canReviewAiFlags(null)).toBe(false);
  });
});

describe('AI provider seam (§0.1.3 fail-safe)', () => {
  it('falls back to deterministic text with no provider attached', async () => {
    expect(hasAiProvider()).toBe(false);
    const res = await runAiJson(
      { feature: 'F3', language: 'ar', system: 'summarise', userJson: { a: 1 } },
      () => 'deterministic summary'
    );
    expect(res.text).toBe('deterministic summary');
    expect(res.outcome.status).toBe('fallback');
  });

  it('returns provider text once and caches identical requests', async () => {
    let calls = 0;
    setActiveProvider(async () => {
      calls += 1;
      return {
        text: 'model text',
        model: 'claude-test',
        status: 'ok' as const,
        latencyMs: 5,
      };
    });
    const req = {
      feature: 'F3' as const,
      language: 'ar' as const,
      system: 'summarise',
      userJson: { rows: 12 },
    };
    expect((await runAiJson(req, () => 'fb')).text).toBe('model text');
    expect((await runAiJson(req, () => 'fb')).text).toBe('model text');
    expect(calls).toBe(1);
    expect(hasAiProvider()).toBe(true);
  });

  it('treats a provider that never answers as down', async () => {
    setActiveProvider(async () => {
      await new Promise((r) => setTimeout(r, 50));
      return { text: 'too late', model: 'slow', status: 'ok' as const, latencyMs: 50 };
    });
    const res = await runAiJson(
      {
        feature: 'F5',
        language: 'ar',
        system: 'answer',
        userJson: {},
        timeoutMs: 10,
      },
      () => 'rule-based answer'
    );
    expect(res.text).toBe('rule-based answer');
    expect(res.outcome.status).toBe('fallback');
  });

  it('falls back when the provider errors or returns nothing', async () => {
    setActiveProvider(async () => {
      throw new Error('provider down');
    });
    const errored = await runAiJson(
      { feature: 'F7', language: 'ar', system: 'brief', userJson: {} },
      () => 'brief'
    );
    expect(errored.text).toBe('brief');
    expect(errored.outcome.status).toBe('fallback');

    setActiveProvider(async () => ({
      text: null,
      model: 'x',
      status: 'error' as const,
      latencyMs: 1,
    }));
    const empty = await runAiJson(
      { feature: 'F7', language: 'ar', system: 'brief', userJson: {} },
      () => 'brief'
    );
    expect(empty.text).toBe('brief');
  });
});

describe('AI audit log (§0.1.5)', () => {
  it('caps summaries and defaults the status', () => {
    const entry = buildAiAuditEntry({
      id: FLAG_ID,
      companyId: COMPANY,
      feature: 'F2',
      inputSummary: 'x'.repeat(400),
      outputSummary: null,
    });
    expect(entry.input_summary).toHaveLength(301);
    expect(entry.input_summary!.endsWith('…')).toBe(true);
    expect(entry.output_summary).toBeNull();
    expect(entry.status).toBe('ok');
    expect(entry.role).toBeNull();
  });

  it('keeps the newest entries within the bound', () => {
    const rows = Array.from({ length: AI_AUDIT_LIMIT + 40 }, (_, i) =>
      buildAiAuditEntry({
        id: `${i}`,
        companyId: COMPANY,
        feature: 'F3',
        occurredAt: new Date(1700000000000 - i).toISOString(),
      })
    );
    const trimmed = trimAuditLog(rows);
    expect(trimmed).toHaveLength(AI_AUDIT_LIMIT);
    expect(trimmed[0].id).toBe('0');
  });
});

describe('AI state in Local Mode', () => {
  it('seeds settings for every feature plus a reviewable queue', () => {
    const state = enterDemo('owner');
    expect(state.ai_settings.map((s) => s.feature_code)).toEqual([
      ...AI_FEATURE_CODES,
    ]);
    expect(state.ai_flags).toHaveLength(3);
    expect(state.ai_flags.filter((f) => f.status === 'open')).toHaveLength(2);
    expect(
      state.ai_flags.every((f) => f.company_id === state.company.id)
    ).toBe(true);
    expect(state.ai_audit_log).toHaveLength(1);
  });

  it('saves, reviews and toggles through the store', () => {
    const state = enterDemo('manager');
    const created = flag({ nowIso: '2026-11-01T08:00:00.000Z' });
    const seededCount = getDemoState()!.ai_flags.length;
    demoSaveAiFlag(created);
    expect(getDemoState()!.ai_flags[0].id).toBe(FLAG_ID);

    demoSaveAiFlag({ ...created, reason_text: 'updated' });
    expect(getDemoState()!.ai_flags).toHaveLength(seededCount + 1);
    expect(getDemoState()!.ai_flags[0].reason_text).toBe('updated');

    demoReviewAiFlag(FLAG_ID, 'confirmed', 'looks right');
    const reviewed = getDemoState()!.ai_flags[0];
    expect(reviewed.status).toBe('confirmed');
    expect(reviewed.reviewed_by).toBe(state.profile.id);
    expect(reviewed.reviewer_note).toBe('looks right');

    demoUpdateAiSetting('F6', { enabled: false, thresholds_json: { trend_weeks: 6 } });
    const setting = getDemoState()!.ai_settings.find((s) => s.feature_code === 'F6')!;
    expect(setting.enabled).toBe(false);
    expect(setting.thresholds_json).toMatchObject({ trend_weeks: 6 });
    expect(thresholdsFor(getDemoState()!.ai_settings, 'F6')).toMatchObject({
      trend_weeks: 6,
      window_days: defaultThresholds('F6').window_days,
    });

    demoLogAiAudit(
      buildAiAuditEntry({
        id: '55555555-5555-4555-8555-555555555555',
        companyId: state.company.id,
        feature: 'F6',
        status: 'fallback',
      })
    );
    expect(getDemoState()!.ai_audit_log[0].status).toBe('fallback');
  });

  it('backfills AI fields for a state saved before this release', () => {
    enterDemo('manager');
    const envelope = JSON.parse(exportDemoState()) as {
      state: Record<string, unknown>;
    };
    delete envelope.state.ai_flags;
    delete envelope.state.ai_settings;
    delete envelope.state.ai_audit_log;
    const state = importDemoState(JSON.stringify(envelope));
    expect(state.ai_flags).toEqual([]);
    expect(state.ai_audit_log).toEqual([]);
    expect(state.ai_settings.map((s) => s.feature_code)).toEqual([
      ...AI_FEATURE_CODES,
    ]);
  });
});
