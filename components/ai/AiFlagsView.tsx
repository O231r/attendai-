'use client';

/**
 * AI review screen (AI Features Spec §0.1.1 human-in-the-loop,
 * §0.3 shared tables, F6 acceptance: flags show evidence and a
 * dismiss/confirm action, managers only).
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Bot, ScanEye } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/shared/EmptyState';
import { useDemo } from '@/lib/demo/context';
import {
  demoReviewAiFlag,
  demoUpdateAiSetting,
} from '@/lib/demo/store';
import {
  reviewAiFlagAction,
  setAiFeatureAction,
} from '@/app/actions/ai';
import { ReportSummaryPanel } from '@/components/ai/ReportSummaryPanel';
import { LocationRiskPanel } from '@/components/ai/LocationRiskPanel';
import { useRouter } from '@/lib/navigation';
import { AI_FEATURE_CODES } from '@/lib/ai/rules';
import type { AiFeatureCode, AiFlagStatus, AiSeverity } from '@/lib/ai/rules';
import { formatDate, formatTime } from '@/lib/dates';
import { useHourCycle } from '@/lib/timeFormat';
import type {
  AiAuditRow,
  AiFlagRow,
  AiSettingRow,
} from '@/lib/supabase/types';

const SEVERITY_VARIANT: Record<AiSeverity, 'danger' | 'warning' | 'default'> =
  {
    high: 'danger',
    medium: 'warning',
    low: 'default',
  };

const STATUS_VARIANT: Record<
  AiFlagStatus,
  'default' | 'info' | 'success' | 'danger'
> = {
  open: 'default',
  reviewed: 'info',
  dismissed: 'success',
  confirmed: 'danger',
};

export function AiFlagsView({
  mode,
  flags,
  settings,
  audit,
  employeeNames,
  locale,
}: {
  mode: 'demo' | 'live';
  flags: AiFlagRow[];
  settings: AiSettingRow[];
  audit: AiAuditRow[];
  employeeNames: Record<string, string>;
  locale: string;
}) {
  const t = useTranslations('ai');
  const tc = useTranslations('common');
  const hourCycle = useHourCycle();
  const { refreshDemo } = useDemo();
  const router = useRouter();

  const [reviewing, setReviewing] = useState<AiFlagRow | null>(null);
  const [outcome, setOutcome] = useState<'dismissed' | 'confirmed'>('dismissed');
  const [note, setNote] = useState('');

  async function submitReview() {
    if (!reviewing) return;
    try {
      if (mode === 'demo') {
        demoReviewAiFlag(reviewing.id, outcome, note);
        refreshDemo();
      } else {
        await reviewAiFlagAction({
          flagId: reviewing.id,
          status: outcome,
          note,
        });
        router.refresh();
      }
      toast.success(t('toastReviewed'));
      setReviewing(null);
      setNote('');
    } catch {
      toast.error(t('reviewFailed'));
    }
  }

  async function toggleFeature(feature: AiFeatureCode, enabled: boolean) {
    try {
      if (mode === 'demo') {
        demoUpdateAiSetting(feature, { enabled });
        refreshDemo();
      } else {
        await setAiFeatureAction({ feature, enabled });
        router.refresh();
      }
    } catch {
      toast.error(t('toggleFailed'));
    }
  }

  const openCount = flags.filter((f) => f.status === 'open').length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-ink">
          <ScanEye className="h-5 w-5 text-brand-500" />
          {t('title')}
        </h1>
        <p className="mt-1 text-sm text-muted">{t('subtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {t('featuresTitle')}
            <Badge variant={openCount > 0 ? 'warning' : 'default'}>
              {t('openCount', { count: openCount })}
            </Badge>
          </CardTitle>
        </CardHeader>
        <ul className="divide-y divide-rule">
          {AI_FEATURE_CODES.map((feature) => {
            const setting = settings.find(
              (s) => s.feature_code === feature
            );
            const enabled = setting?.enabled ?? true;
            return (
              <li
                key={feature}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-ink">
                    <span className="text-brand-600" dir="ltr">
                      {feature}
                    </span>{' '}
                    · {t(`features.${feature}`)}
                  </p>
                  <p className="mt-0.5 text-13 text-muted">
                    {t(`about.${feature}`)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant={enabled ? 'outline' : 'secondary'}
                  size="sm"
                  className="ms-auto shrink-0"
                  aria-pressed={enabled}
                  aria-label={`${t(`features.${feature}`)}: ${
                    enabled ? t('on') : t('off')
                  }`}
                  onClick={() => toggleFeature(feature, !enabled)}
                >
                  {enabled ? t('on') : t('off')}
                </Button>
              </li>
            );
          })}
        </ul>
      </Card>

      <ReportSummaryPanel mode={mode} settings={settings} />

      {mode === 'live' ? <LocationRiskPanel settings={settings} /> : null}

      {flags.length === 0 ? (
        <EmptyState
          icon={Bot}
          title={t('noFlags')}
          hint={t('noFlagsHint')}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{t('flagsTitle')}</CardTitle>
          </CardHeader>
          <ul className="divide-y divide-rule">
            {flags.map((flag) => (
              <li key={flag.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="info" className="!font-mono" dir="ltr">
                    {flag.feature_code}
                  </Badge>
                  <Badge variant={SEVERITY_VARIANT[flag.severity]}>
                    {t(`severity.${flag.severity}`)}
                  </Badge>
                  <Badge variant={STATUS_VARIANT[flag.status]}>
                    {t(`status.${flag.status}`)}
                  </Badge>
                  {flag.employee_id && employeeNames[flag.employee_id] ? (
                    <span className="text-sm font-semibold text-ink">
                      {employeeNames[flag.employee_id]}
                    </span>
                  ) : null}
                  <span className="ms-auto text-xs text-muted">
                    {formatDate(flag.created_at, locale)}{' '}
                    {formatTime(flag.created_at, locale, undefined, hourCycle)}
                  </span>
                </div>
                <p className="mt-2 text-sm text-ink">
                  {flag.reason_text}
                </p>
                {Object.keys(flag.evidence_json ?? {}).length > 0 ? (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-bold text-muted">
                      {t('evidence')}
                    </summary>
                    <pre
                      className="mt-1 overflow-x-auto rounded-xl bg-raised p-3 text-xs text-ink"
                      dir="ltr"
                    >
                      {JSON.stringify(flag.evidence_json, null, 2)}
                    </pre>
                  </details>
                ) : null}
                {flag.status !== 'open' ? (
                  <p className="mt-2 text-13 text-muted">
                    {t('reviewedBy', {
                      name:
                        (flag.reviewed_by && employeeNames[flag.reviewed_by]) ||
                        t('reviewerManager'),
                      time: formatTime(flag.reviewed_at ?? flag.created_at, locale, undefined, hourCycle),
                    })}
                    {flag.reviewer_note ? ` — ${flag.reviewer_note}` : ''}
                  </p>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      aria-label={`${t('dismiss')} ${flag.feature_code}`}
                      onClick={() => {
                        setOutcome('dismissed');
                        setReviewing(flag);
                      }}
                    >
                      {t('dismiss')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      aria-label={`${t('confirm')} ${flag.feature_code}`}
                      onClick={() => {
                        setOutcome('confirmed');
                        setReviewing(flag);
                      }}
                    >
                      {t('confirm')}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('auditTitle')}</CardTitle>
        </CardHeader>
        {audit.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-muted">{t('auditEmpty')}</p>
        ) : (
          <ul className="divide-y divide-rule">
            {audit.slice(0, 30).map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-center gap-2 px-5 py-2.5 text-xs"
              >
                <span className="font-mono text-brand-600" dir="ltr">
                  {entry.feature_code}
                </span>
                <span className="text-ink">{entry.model_used ?? '—'}</span>
                <Badge
                  variant={
                    entry.status === 'ok'
                      ? 'success'
                      : entry.status === 'fallback'
                        ? 'warning'
                        : 'danger'
                  }
                >
                  {t(`auditStatus.${entry.status}`)}
                </Badge>
                {entry.latency_ms != null ? (
                  <span className="text-muted">
                    {tc('milliseconds', { value: entry.latency_ms })}
                  </span>
                ) : null}
                <span className="min-w-0 flex-1 basis-full text-muted sm:basis-auto">
                  {entry.output_summary}
                </span>
                <span className="text-muted">
                  {formatDate(entry.occurred_at, locale)}{' '}
                  {formatTime(entry.occurred_at, locale, undefined, hourCycle)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Dialog
        open={reviewing !== null}
        onClose={() => setReviewing(null)}
        title={t('reviewTitle')}
        description={reviewing?.reason_text}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setReviewing(null)}>
              {t('cancel')}
            </Button>
            <Button type="button" onClick={submitReview}>
              {t('save')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm font-semibold text-ink">
            {outcome === 'dismissed' ? t('dismiss') : t('confirm')}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="aiReviewNote">{t('noteLabel')}</Label>
            <Input
              id="aiReviewNote"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('notePlaceholder')}
            />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
