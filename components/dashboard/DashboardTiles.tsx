'use client';

import { useLocale, useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { formatNumber } from '@/lib/dates';
import { useAnimatedNumber } from '@/lib/motion';
import type { LiveStatus } from '@/lib/realtime/useLiveAttendance';

export interface DashboardTilesData {
  total: number;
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
  /** The board's one answer figure, set larger than its siblings. */
  lead?: boolean;
}[] = [
  { key: 'total', labelKey: 'totalEmployees' },
  { key: 'present', labelKey: 'presentNow', lead: true },
  { key: 'absent', labelKey: 'absent', alarm: true },
  { key: 'late', labelKey: 'late', alarm: true },
  { key: 'onBreak', labelKey: 'onBreak' },
  { key: 'onLeave', labelKey: 'onLeave' },
];

/**
 * Headcount strip (FR-6.1).
 *
 * One panel divided by hairlines rather than separate cards: the six
 * numbers are one reading of the same moment, and gradient tiles
 * made a manager rank them by colour instead of by value.
 *
 * The numbers come from one authoritative read; the socket only says
 * "something changed, re-read". Patching them from the partial payload
 * that arrives over the wire is how a dashboard ends up disagreeing
 * with its own database.
 */
function TileFigure({ value, locale }: { value: number; locale: string }) {
  const animated = useAnimatedNumber(value);
  return <>{formatNumber(animated, locale)}</>;
}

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
      <dl className="panel grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-3 xl:grid-cols-6">
        {CELLS.map(({ key, labelKey, alarm, lead }) => {
          const value = data[key];
          return (
            <div key={key} className="bg-surface px-4 py-3.5">
              <dt className="text-xs font-semibold text-muted">
                {t(labelKey)}
              </dt>
              <dd
                className={cn(
                  'mt-1 animate-[figure-pop_0.35s_ease-out] font-bold tabular-nums',
                  lead ? 'text-[30px] leading-[1.15]' : 'text-2xl',
                  alarm && value > 0 ? 'text-negative' : 'text-ink'
                )}
              >
                <TileFigure value={value} locale={locale} />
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
                ? 'bg-positive animate-pulse'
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
