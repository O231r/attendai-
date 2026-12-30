'use client';

/**
 * Attendance history list (FR-7.2: part of the
 * employee profile).
 */
import { useTranslations } from 'next-intl';
import { ClipboardList } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import {
  formatDate,
  formatMinutes,
  formatTime,
} from '@/lib/dates';
import { useHourCycle } from '@/lib/timeFormat';
import type { AttendanceLog } from '@/lib/supabase/types';

const STATUS_VARIANT: Record<string, 'success' | 'warning' | 'info' | 'default'> = {
  present: 'success',
  late: 'warning',
  absent: 'default',
  leave: 'info',
  holiday: 'info',
};

export function AttendanceHistoryView({
  logs,
  locale,
}: {
  logs: AttendanceLog[];
  locale: string;
}) {
  const t = useTranslations('attendance');
  const hourCycle = useHourCycle();

  if (logs.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        title={t('noRecords')}
      />
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-ink">
        {t('title')}
      </h1>
      <Card className="p-0">
        <CardHeader className="p-5 pb-3">
          <CardTitle>{t('history')}</CardTitle>
        </CardHeader>
        <ul className="divide-y divide-rule">
          {logs.map((log) => (
            <li
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
            >
              <div>
                <p className="text-sm font-bold text-ink">
                  {formatDate(log.work_date, locale)}
                </p>
                <p className="text-13 font-semibold text-muted">
                  {t('checkIn')}:{' '}
                  {formatTime(log.check_in_at, locale, undefined, hourCycle)}{' '}
                  · {t('checkOut')}:{' '}
                  {formatTime(log.check_out_at, locale, undefined, hourCycle)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {log.worked_minutes != null && log.worked_minutes > 0 ? (
                  <Badge>
                    {t('workedMinutes')}:{' '}
                    {formatMinutes(log.worked_minutes, locale)}
                  </Badge>
                ) : null}
                {(log.late_minutes ?? 0) > 0 ? (
                  <Badge variant="warning">
                    {t('lateMinutes', { minutes: log.late_minutes ?? 0 })}
                  </Badge>
                ) : null}
                <Badge variant={STATUS_VARIANT[log.status ?? 'present'] ?? 'default'}>
                  {t(log.status ?? 'present')}
                </Badge>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
