'use client';

/**
 * F3 summary card (AI Features Spec F3).
 *
 * It sits inside the printable block so the narrative lands on page 1
 * of the PDF, and it always says which numbers came from where: a
 * rules-based summary is labelled as computed on this device, and a
 * rejected or missing model answer is shown as a logged note instead
 * of silently changing the report.
 */
import { useTranslations } from 'next-intl';
import { Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type {
  ReportSummary,
  ReportSummaryNote,
} from '@/lib/ai/report-summary';

const RENDERABLE_NOTES: ReportSummaryNote[] = [
  'provider_fallback',
  'numbers_rejected',
];

function BulletList({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-3">
      <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
        {label}
      </h3>
      <ul className="mt-1 list-disc space-y-1 ps-5 text-sm text-slate-700">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function ReportSummaryCard({
  summary,
  note,
  busy,
  onRegenerate,
}: {
  summary: ReportSummary | null;
  note: ReportSummaryNote;
  busy: boolean;
  onRegenerate: () => void;
}) {
  const t = useTranslations('reports');

  if (!summary && !busy) return null;

  return (
    <Card id="report-summary" className="mb-4 break-inside-avoid p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <Sparkles className="h-4 w-4 text-brand-500" />
          {t('summary.title')}
          {summary ? (
            <Badge variant={summary.source === 'ai' ? 'info' : 'default'}>
              {summary.source === 'ai'
                ? summary.model
                : t('summary.localBadge')}
            </Badge>
          ) : null}
        </h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={onRegenerate}
          disabled={busy}
          className="print:hidden"
        >
          {t('summary.regenerate')}
        </Button>
      </div>

      {busy || !summary ? (
        <p className="mt-2 text-sm font-semibold text-slate-500">
          {t('summary.generating')}
        </p>
      ) : (
        <div className="mt-2">
          <p className="text-sm font-bold text-slate-800">{summary.headline}</p>
          <BulletList
            label={t('summary.findings')}
            items={summary.key_findings}
          />
          <BulletList label={t('summary.risks')} items={summary.risks} />
          <BulletList
            label={t('summary.actions')}
            items={summary.suggested_actions}
          />
        </div>
      )}

      {note && RENDERABLE_NOTES.includes(note) ? (
        <p className="mt-3 text-[11px] font-semibold text-slate-500">
          {t(`summaryNotes.${note}`)}
        </p>
      ) : null}
    </Card>
  );
}
