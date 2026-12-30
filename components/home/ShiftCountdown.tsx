'use client';

/**
 * Shift countdown (FR-4.2): "time until shift starts / ends".
 */
import { useLocale } from 'next-intl';
import { useTranslations } from 'next-intl';
import { Clock3 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import {
  formatCountdown,
  useCountdown,
} from './useCountdown';
import { formatTime } from '@/lib/dates';
import { useHourCycle } from '@/lib/timeFormat';
import type { Shift } from '@/lib/supabase/types';

function shiftDate(isoDate: string, time: string): Date {
  // time is "HH:MM:SS" in the company timezone; for
  // display purposes we build it from the local clock.
  const [h, m] = time.split(':').map(Number);
  const d = new Date(isoDate);
  d.setHours(h, m, 0, 0);
  return d;
}

export function ShiftCountdown({
  shift,
  workDate,
}: {
  shift: Shift | null;
  workDate: string;
}) {
  const t = useTranslations('home');
  const locale = useLocale();
  const hourCycle = useHourCycle();

  const startTarget = shift
    ? shiftDate(workDate, shift.start_time).toISOString()
    : null;
  const endTarget = shift
    ? shiftDate(workDate, shift.end_time).toISOString()
    : null;

  const toStart = useCountdown(startTarget);
  const toEnd = useCountdown(endTarget);
  const started = toStart === 0 && Boolean(shift);

  return (
    <Card className="p-6">
      <div className="flex items-center gap-2">
        <Clock3 className="h-4 w-4 text-brand-500" />
        <span className="text-sm font-bold text-ink">
          {shift?.name ?? t('noShift')}
        </span>
      </div>

      {shift ? (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between rounded-2xl bg-raised px-4 py-3">
            <span className="text-xs font-semibold text-muted">
              {formatTime(
                shiftDate(workDate, shift.start_time).toISOString(),
                locale, undefined, hourCycle
              )}{' '}
              –{' '}
              {formatTime(
                shiftDate(workDate, shift.end_time).toISOString(),
                locale, undefined, hourCycle
              )}
            </span>
            <span className="text-xs font-bold text-muted">
              {t('today')}
            </span>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold tabular-nums text-brand-600">
              {formatCountdown(started ? toEnd : toStart, locale)}
            </p>
            <p className="text-xs font-bold text-muted">
              {started ? t('untilEnd') : t('untilShift')}
            </p>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-13 text-muted">
          {t('noShift')}
        </p>
      )}
    </Card>
  );
}
