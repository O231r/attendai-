'use client';

import { useLocale, useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { formatNumber } from '@/lib/dates';
import type { LiveStatus } from '@/lib/realtime/useLiveAttendance';

export interface DashboardTilesData {
  present: number;
  late: number;
  absent: number;
  onBreak: number;
  onLeave: number;
}

const CELLS: {
  key: keyof DashboardTilesData;
  labelKey: string;
  /** Counting something that went wrong, so a non-zero prints in red. */
  alarm?: boolean;
}[] = [
  { key: 'present', labelKey: 'presentNow' },
  { key: 'late', labelKey: 'late', alarm: true },
  { key: 'absent', labelKey: 'absent', alarm: true },
  { key: 'onBreak', labelKey: 'onBreak' },
  { key: 'onLeave', labelKey: 'onLeave' },
];

/**
 * Headcount strip (FR-6.1).
 *
 * One panel divided by hairlines rather than five cards: the five
 * numbers are one reading of the same moment, and five gradient tiles
 * made a manager rank them by colour instead of by value.
 *
 * The numbers come from one authoritative read; the socket only says
 * "something changed, re-read". Patching them from the partial payload
 * that arrives over the wire is how a dashboard ends up disagreeing
 * with its own database.
 */
export function DashboardTiles({
  data,
  liveStatus,
}: {
  data: DashboardTilesData;
  /** FR-6.1: says out loud when the numbers are not live. */
  liveStatus?: LiveStatus;
}) {
  const t = useTranslations('dashboard');
  const locale = useLocale();

  return (
    <div>
      <dl className="panel grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-3 xl:grid-cols-5">
        {CELLS.map(({ key, labelKey, alarm }, i) => {
          const value = data[key];
          // Five cells never fill a 2- or 3-column row, and the gap
          // would show the hairline ground through it.
          const last = i === CELLS.length - 1;
          return (
            <div
              key={key}
              className={cn(
                'bg-surface px-4 py-3.5',
                last && 'col-span-2 sm:col-span-2 xl:col-span-1'
              )}
            >
              <dt className="text-xs font-semibold text-muted">
                {t(labelKey)}
              </dt>
              <dd
                className={cn(
                  'mt-1 text-2xl font-bold tabular-nums',
                  alarm && value > 0 ? 'text-negative' : 'text-ink'
                )}
              >
                {formatNumber(value, locale)}
              </dd>
            </div>
          );
        })}
      </dl>

      {liveStatus ? (
        <p className="mt-2 flex items-center gap-1.5 text-13 font-semibold text-muted">
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              liveStatus === 'live'
                ? 'bg-positive'
                : liveStatus === 'connecting'
                  ? 'bg-note-ink'
                  : 'bg-line'
            )}
          />
          {t(`live.${liveStatus}`)}
        </p>
      ) : null}
    </div>
  );
}
