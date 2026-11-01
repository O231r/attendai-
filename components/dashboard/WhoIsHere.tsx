'use client';

import { useTranslations } from 'next-intl';
import { MapPin, Navigation } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import { UsersRound } from 'lucide-react';
import { formatTime } from '@/lib/dates';
import { Avatar } from '@/components/shared/Avatar';
import type { AttendanceLog, Employee } from '@/lib/supabase/types';

interface WhoRow {
  log: AttendanceLog;
  employee: Employee | null;
}

/**
 * Live "who is where" list (FR-6.2) — checked-in
 * employees with time and distance.
 */
export function WhoIsHere({
  rows,
  locale,
}: {
  rows: WhoRow[];
  locale: string;
}) {
  const t = useTranslations('dashboard');

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={UsersRound}
        title={t('presentNow')}
        hint={t('noAlerts')}
      />
    );
  }

  return (
    <Card className="p-0">
      <CardHeader className="p-5 pb-3">
        <CardTitle className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-brand-500" />
          {t('whoIsHere')}
        </CardTitle>
      </CardHeader>
      <ul className="divide-y divide-slate-100">
        {rows.map(({ log, employee }) => (
          <li
            key={log.id}
            className="flex items-center justify-between gap-3 px-5 py-3"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Avatar
                src={employee?.avatar_url ?? null}
                name={employee?.full_name ?? ''}
                id={employee?.id ?? log.id}
                size="sm"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-800">
                  {employee?.full_name ?? t('noName')}
                </p>
                <p className="text-[11px] font-semibold text-slate-500">
                  {t('time')}:{' '}
                  {formatTime(log.check_in_at, locale)}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {log.distance_m != null ? (
                <Badge variant="info">
                  <Navigation className="h-3 w-3" />
                  {Math.round(log.distance_m)} m
                </Badge>
              ) : null}
              {log.late_minutes != null && log.late_minutes > 0 ? (
                <Badge variant="warning">
                  +{log.late_minutes}m
                </Badge>
              ) : (
                <Badge variant="success">✓</Badge>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
