'use client';

/**
 * Manager view of today's attendance (FR-6.2).
 */
import { useTranslations } from 'next-intl';
import { ClipboardList } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/shared/EmptyState';
import { formatTime } from '@/lib/dates';
import type { AttendanceLog, Employee } from '@/lib/supabase/types';

export function AttendanceAdminView({
  logs,
  employees,
  locale,
}: {
  logs: (AttendanceLog & { employee?: Employee | null })[];
  employees: Employee[];
  locale: string;
}) {
  const t = useTranslations('attendance');

  if (logs.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        title={t('noRecords')}
      />
    );
  }

  const empById = new Map(employees.map((e) => [e.id, e]));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold text-slate-900">
        {t('title')}
      </h1>
      <Card className="p-0">
        <CardHeader className="p-5 pb-3">
          <CardTitle>{t('history')}</CardTitle>
        </CardHeader>
        <ul className="divide-y divide-slate-100">
          {logs
            .slice()
            .sort((a, b) =>
              (b.check_in_at ?? '').localeCompare(a.check_in_at ?? '')
            )
            .map((log) => {
              const employee =
                log.employee ?? empById.get(log.employee_id) ?? null;
              return (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-800">
                      {employee?.full_name ?? '—'}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-400">
                      {t('checkIn')}:{' '}
                      {formatTime(log.check_in_at, locale)}{' '}
                      · {t('checkOut')}:{' '}
                      {formatTime(log.check_out_at, locale)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {(log.late_minutes ?? 0) > 0 ? (
                      <Badge variant="warning">
                        +{log.late_minutes}m
                      </Badge>
                    ) : null}
                    <Badge
                      variant={
                        log.status === 'late'
                          ? 'warning'
                          : log.status === 'leave'
                            ? 'info'
                            : 'success'
                      }
                    >
                      {log.status ?? 'present'}
                    </Badge>
                  </div>
                </li>
              );
            })}
        </ul>
      </Card>
    </div>
  );
}
