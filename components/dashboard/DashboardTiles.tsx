'use client';

import { useTranslations } from 'next-intl';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import {
  CalendarClock,
  Coffee,
  MoonStar,
  UserCheck,
  UserX,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { LiveStatus } from '@/lib/realtime/useLiveAttendance';

export interface DashboardTilesData {
  present: number;
  late: number;
  absent: number;
  onBreak: number;
  onLeave: number;
}

const TILES: {
  key: keyof DashboardTilesData;
  labelKey: string;
  icon: LucideIcon;
  gradient: string;
  text: string;
}[] = [
  {
    key: 'present',
    labelKey: 'presentNow',
    icon: UserCheck,
    gradient: 'from-emerald-500 to-teal-400',
    text: 'text-emerald-600',
  },
  {
    key: 'late',
    labelKey: 'late',
    icon: CalendarClock,
    gradient: 'from-amber-500 to-orange-400',
    text: 'text-amber-600',
  },
  {
    key: 'absent',
    labelKey: 'absent',
    icon: UserX,
    gradient: 'from-red-500 to-rose-400',
    text: 'text-red-600',
  },
  {
    key: 'onBreak',
    labelKey: 'onBreak',
    icon: Coffee,
    gradient: 'from-cyan-500 to-sky-400',
    text: 'text-cyan-600',
  },
  {
    key: 'onLeave',
    labelKey: 'onLeave',
    icon: MoonStar,
    gradient: 'from-violet-500 to-purple-400',
    text: 'text-violet-600',
  },
];

/**
 * Real-time status tiles (FR-6.1).
 *
 * The numbers come from one authoritative read; the socket only
 * says "something changed, re-read". Patching tiles from the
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

  return (
    <div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        {TILES.map(({ key, labelKey, icon: Icon, gradient, text }) => (
          <Card key={key} className="relative overflow-hidden p-5">
            <div
              className={cn(
                'pointer-events-none absolute -end-8 -top-8 h-24 w-24 rounded-full bg-gradient-to-br opacity-20 blur-xl',
                gradient
              )}
            />
            <div className="relative">
              <span
                className={cn(
                  'mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg',
                  gradient
                )}
              >
                <Icon className="h-5 w-5" />
              </span>
              <p
                className={cn(
                  'text-3xl font-extrabold tabular-nums',
                  text
                )}
              >
                {data[key]}
              </p>
              <p className="text-xs font-bold text-slate-500">
                {t(labelKey)}
              </p>
            </div>
          </Card>
        ))}
      </div>

      {liveStatus ? (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              liveStatus === 'live'
                ? 'animate-pulse bg-emerald-500'
                : liveStatus === 'connecting'
                  ? 'bg-amber-400'
                  : 'bg-slate-300'
            )}
          />
          {t(`live.${liveStatus}`)}
        </p>
      ) : null}
    </div>
  );
}
