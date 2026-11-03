'use client';

/**
 * F2 in Live Mode: the same location rules, run by a manager.
 *
 * An employee's session cannot read the company thresholds or write the
 * review queue (both are manager-only under RLS), so Live Mode does not
 * score at the moment of check-in the way Local Mode does. This asks
 * the server to re-read recent check-ins and queue anything that does
 * not add up. It creates flags and nothing else — no attendance record
 * is written or changed, and the manager still decides.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { ShieldAlert } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { assessLocationRiskAction } from '@/app/actions/ai';
import { aiFeatureEnabled } from '@/lib/ai/rules';
import type { AiSettingRow } from '@/lib/supabase/types';

export function LocationRiskPanel({
  settings,
}: {
  settings: AiSettingRow[];
}) {
  const t = useTranslations('ai.location');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    scored: number;
    flagged: number;
  } | null>(null);

  if (!aiFeatureEnabled(settings, 'F2')) {
    return (
      <Card className="p-5">
        <p className="text-sm font-bold text-slate-600">{t('disabled')}</p>
      </Card>
    );
  }

  async function run() {
    setBusy(true);
    try {
      const outcome = await assessLocationRiskAction();
      setResult(outcome);
      toast.success(t('toast', outcome));
    } catch {
      toast.error(t('failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-brand-500" />
          {t('title')}
        </CardTitle>
      </CardHeader>
      <div className="space-y-3 px-5 pb-5">
        <p className="text-xs font-semibold text-slate-500">{t('hint')}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" onClick={run} disabled={busy}>
            {busy ? t('running') : t('run')}
          </Button>
          {result ? (
            <p className="text-sm font-bold text-slate-700">
              {t('result', result)}
            </p>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
