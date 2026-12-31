'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  CalendarDays,
  Clock,
  Coffee,
  UserCheck,
  UserX,
  Users,
  type LucideIcon,
} from 'lucide-react';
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
  icon: LucideIcon;
  /** Counting something that went wrong, so a non-zero prints in red. */
  alarm?: boolean;
  /** The board's one answer figure, set larger than its siblings. */
  lead?: boolean;
}[] = [
  { key: 'total', labelKey: 'totalEmployees', icon: Users },
  { key: 'present', labelKey: 'presentNow', icon: UserCheck, lead: true },
  { key: 'absent', labelKey: 'absent', icon: UserX, alarm: true },
  { key: 'late', labelKey: 'late', icon: Clock, alarm: true },
  { key: 'onBreak', labelKey: 'onBreak', icon: Coffee },
  { key: 'onLeave', labelKey: 'onLeave', icon: CalendarDays },
];

function TileFigure({ value, locale }: { value: number; locale: string }) {
  const animated = useAnimatedNumber(value);
  return <>{formatNumber(animated, locale)}</>;
}

/**
 * Headcount board (FR-6.1), lively treatment (amended 2026-12-28):
 * six glass cards over the ambient ground, each with a gradient
 * icon chip, a figure that counts up on load and eases whenever
 * live data moves it, and a presence bar under the lead figure.
 *
 * The numbers still come from one authoritative read; the socket
 * only says "something changed, re-read". Patching them from the
 * partial payload that arrives over the wire is how a dashboard
 * ends up disagreeing with its own database.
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
  const presentPct =
    data.total > 0 ? Math.round((data.present / data.total) * 100) : 0;

  return (
    <div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {CELLS.map(({ key, labelKey, icon: Icon, alarm, lead }) => {
          const value = data[key];
          const isAlarm = !!(alarm && value > 0);
          return (
            <div
              key={key}
              className="glass group rounded-3xl border border-line p-4 shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-lift"
            >
              <span
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br text-on-primary shadow-glow transition-transform duration-300 group-hover:scale-110',
                  isAlarm
                    ? 'from-negative to-neg-ink'
                    : 'from-brand-500 to-brand-700'
                )}
              >
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <dt className="mt-3 text-xs font-semibold text-muted">
                {t(labelKey)}
              </dt>
              <dd
                className={cn(
                  'mt-1 animate-[figure-pop_0.35s_ease-out] font-bold tabular-nums',
                  lead
                    ? 'text-gradient text-[30px] leading-[1.15]'
                    : 'text-2xl',
                  isAlarm ? 'text-negative' : lead ? undefined : 'text-ink'
                )}
              >
                <TileFigure value={value} locale={locale} />
              </dd>
              {lead ? (
                <span
                  aria-hidden="true"
                  className="mt-2 block h-1.5 overflow-hidden rounded-full bg-raised"
                >
                  <span
                    className="block h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-600 transition-[width] duration-700 ease-out"
                    style={{ width: `${presentPct}%` }}
                  />
                </span>
              ) : null}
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
