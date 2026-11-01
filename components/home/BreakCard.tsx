'use client';

/**
 * Break tracker (FR-3.1–3.3).
 * One break per day, max 60 minutes — enforced by the
 * `start_break()` / `end_break()` database functions.
 * Demo Mode writes locally only (Section 6).
 */
import { useEffect, useState } from 'react';
import { useRouter } from '@/lib/navigation';
import { useLocale } from 'next-intl';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Coffee, Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatCountdown } from './useCountdown';
import { useDemo } from '@/lib/demo/context';
import { demoEndBreak, demoStartBreak } from '@/lib/demo/store';
import { rpcErrorKey } from '@/lib/auth/routing';
import type { BreakRow } from '@/lib/supabase/types';

const BREAK_LIMIT_MIN = 60;

export function BreakCard({
  mode,
  openBreak,
}: {
  mode: 'demo' | 'live';
  openBreak: BreakRow | null;
}) {
  const t = useTranslations('home');
  const tt = useTranslations('toast');
  const tc = useTranslations('errors');
  const router = useRouter();
  const locale = useLocale();
  const { refreshDemo } = useDemo();
  const [busy, setBusy] = useState(false);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!openBreak) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [openBreak]);

  const usedMs = openBreak?.started_at
    ? Math.max(0, now - new Date(openBreak.started_at).getTime())
    : 0;
  const usedMin = Math.floor(usedMs / 60000);
  const remainingMs = Math.max(
    0,
    BREAK_LIMIT_MIN * 60000 - usedMs
  );
  const overLimit = usedMin > BREAK_LIMIT_MIN;

  async function handleStart() {
    setBusy(true);
    try {
      if (mode === 'demo') {
        demoStartBreak();
        refreshDemo();
      } else {
        const res = await fetch('/api/breaks/start', {
          method: 'POST',
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error ?? 'unexpected');
        router.refresh();
      }
      toast.success(tt('breakStarted'));
    } catch (err) {
      const key = rpcErrorKey(err);
      toast.error(tc(key));
    } finally {
      setBusy(false);
    }
  }

  async function handleEnd() {
    setBusy(true);
    try {
      if (mode === 'demo') {
        demoEndBreak();
        refreshDemo();
      } else {
        const res = await fetch('/api/breaks/end', {
          method: 'POST',
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error ?? 'unexpected');
        router.refresh();
      }
      toast.success(tt('breakEnded'));
    } catch (err) {
      const key = rpcErrorKey(err);
      toast.error(tc(key));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-6">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Coffee className="h-4 w-4 text-brand-500" />
          <span className="text-sm font-bold text-slate-700">
            {t('breakLabel')}
          </span>
        </div>
        {openBreak ? (
          <span className="flex items-center gap-1.5 text-xs font-bold text-amber-600">
            <Timer className="h-3.5 w-3.5" />
            {t('onBreak')}
          </span>
        ) : null}
      </div>

      {openBreak ? (
        <div className="mb-4">
          <p
            className={`text-3xl font-extrabold tabular-nums ${
              overLimit ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {formatCountdown(usedMs, locale)}
          </p>
          <p className="text-[11px] font-semibold text-slate-500">
            {t('breakEndsIn')}{' '}
            {overLimit
              ? `+${usedMin - BREAK_LIMIT_MIN} min`
              : formatCountdown(remainingMs, locale)}
          </p>
          {overLimit ? (
            <p className="mt-1 rounded-xl bg-red-50 px-3 py-1.5 text-xs font-bold text-red-600">
              {t('breakEndsIn')} — {usedMin - BREAK_LIMIT_MIN}{' '}
              {t('common.minutes')}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="mb-4 text-xs text-slate-500">{t('breakInfo')}</p>
      )}

      {openBreak ? (
        <Button
          variant="secondary"
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={handleEnd}
        >
          <Coffee className="h-4 w-4" />
          {t('endBreak')}
        </Button>
      ) : (
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={handleStart}
        >
          <Coffee className="h-4 w-4" />
          {t('startBreak')}
        </Button>
      )}
    </Card>
  );
}
