'use client';

/**
 * F3 summary, kept out of the report itself.
 *
 * Reports print numbers and nothing else; the narrative lives with the
 * other AI features on this screen, so an AI sentence can never end up
 * on a document that an employee or the labour office reads as fact.
 * The summary is still written from period aggregates only — rates,
 * counts and averages, never a name or a raw record.
 */
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { ReportSummaryCard } from '@/components/ai/ReportSummaryCard';
import { useDemo } from '@/lib/demo/context';
import { demoId } from '@/lib/demo/seed';
import { demoLogAiAudit } from '@/lib/demo/store';
import { reportSummaryAction } from '@/app/actions/ai';
import { aiFeatureEnabled, thresholdsFor } from '@/lib/ai/rules';
import {
  computeReportAggregates,
  generateReportSummary,
  type ReportSummary,
  type ReportSummaryNote,
} from '@/lib/ai/report-summary';
import { REPORT_KINDS, type ReportKind } from '@/lib/reports/build';
import {
  computePayroll,
  monthEndOf,
  monthStartOf,
} from '@/lib/payroll/calculate';
import { mergePayroll } from '@/lib/payroll/rows';
import { todayInZone } from '@/lib/dates';
import type { AiSettingRow } from '@/lib/supabase/types';

export function ReportSummaryPanel({
  mode,
  settings,
}: {
  mode: 'demo' | 'live';
  settings: AiSettingRow[];
}) {
  const t = useTranslations('ai');
  const kinds = useTranslations('reports.kinds');
  const locale = useLocale();
  const { demo, refreshDemo } = useDemo();

  const today = todayInZone();
  const [kind, setKind] = useState<ReportKind>('monthly');
  const [from, setFrom] = useState(monthStartOf(today));
  const [to, setTo] = useState(today);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [note, setNote] = useState<ReportSummaryNote>(null);
  const [busy, setBusy] = useState(false);

  const enabled = aiFeatureEnabled(settings, 'F3');
  const language: 'ar' | 'en' = locale === 'ar' ? 'ar' : 'en';
  // A payroll report is a month, so the range inputs pick the month and
  // the window is clamped to it rather than to whatever the day fields say.
  const periodFrom = kind === 'payroll' ? monthStartOf(from) : from;
  const periodTo = kind === 'payroll' ? monthEndOf(from) : to;

  if (!enabled) {
    return (
      <Card className="mb-6 p-5">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <Sparkles className="h-4 w-4 text-slate-300" />
          {t('summary.title')}
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          {t('summaryNotes.disabled')}
        </p>
      </Card>
    );
  }

  async function generate(): Promise<void> {
    setBusy(true);
    setNote(null);
    try {
      const result =
        mode === 'demo' && demo
          ? await demoSummary()
          : await reportSummaryAction({
              kind,
              from: periodFrom,
              to: periodTo,
              language,
            });
      setSummary(result.summary);
      setNote(result.note);
    } catch {
      setSummary(null);
      setNote('provider_fallback');
    } finally {
      setBusy(false);
    }
  }

  async function demoSummary(): Promise<{
    summary: ReportSummary | null;
    note: ReportSummaryNote;
  }> {
    if (!demo) return { summary: null, note: 'no_data' };
    const weekendDays = demo.company.weekend_days ?? [5, 6];
    const employeeById = new Map(demo.employees.map((e) => [e.id, e]));
    const payrollMonth = periodFrom.slice(0, 7);
    const payroll = mergePayroll(
      computePayroll(demo.employees, demo.attendance, demo.leaves, {
        periodMonth: payrollMonth,
        todayIso: today,
        weekendDays,
      }),
      demo.payslips.filter((p) => p.period_month === payrollMonth),
      (id) => employeeById.get(id)?.full_name
    );

    const local = await generateReportSummary(
      computeReportAggregates({
        kind,
        employees: demo.employees,
        logs: demo.attendance,
        leaves: demo.leaves,
        breaks: demo.breaks,
        contracts: demo.contracts,
        payroll,
        from: periodFrom,
        to: periodTo,
        todayIso: today,
        weekendDays,
        thresholds: thresholdsFor(settings, 'F3'),
      }),
      {
        id: demoId(),
        companyId: demo.company.id,
        userId: demo.profile.id,
        role: demo.role,
        language,
      }
    );
    // §0.1.5: Local Mode logs the call it just made, in this browser.
    // Nothing to say means nothing was summarised.
    if (local.summary) {
      demoLogAiAudit(local.audit);
      refreshDemo();
    }
    return local;
  }

  return (
    <div className="mb-6">
      <Card className="p-5">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <Sparkles className="h-4 w-4 text-brand-500" />
          {t('summary.title')}
        </h2>
        <p className="mt-1 text-xs text-slate-500">{t('summary.hint')}</p>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="summary-kind" className="text-xs">
              {t('summary.kindLabel')}
            </Label>
            <Select
              id="summary-kind"
              className="mt-1 w-full"
              value={kind}
              onChange={(e) => setKind(e.target.value as ReportKind)}
            >
              {REPORT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {kinds(k)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="summary-from" className="text-xs">
              {t('summary.fromLabel')}
            </Label>
            <Input
              id="summary-from"
              type="date"
              className="mt-1 w-full"
              value={from}
              max={to}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="summary-to" className="text-xs">
              {t('summary.toLabel')}
            </Label>
            <Input
              id="summary-to"
              type="date"
              className="mt-1 w-full"
              value={to}
              min={from}
              max={today}
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
        </div>

        <Button className="mt-4" onClick={() => void generate()} disabled={busy}>
          {busy ? t('summary.generating') : t('summary.generate')}
        </Button>
      </Card>

      <div className="mt-4">
        <ReportSummaryCard
          summary={summary}
          note={note}
          busy={busy}
          onRegenerate={() => void generate()}
        />
        {!busy && !summary && note === 'no_data' ? (
          <p className="text-sm text-slate-500">{t('summaryNotes.no_data')}</p>
        ) : null}
      </div>
    </div>
  );
}
