'use client';

/**
 * Employee "My shifts" list (FR-4.4).
 *
 * Read-only by design: only managers change the planner. The list
 * shows the next 14 days, including overnight shifts, so an employee
 * can see the next two weeks without opening a calendar.
 */
import { useTranslations } from 'next-intl';
import { CalendarDays, Clock3, Moon, SlidersHorizontal } from 'lucide-react';
import { EmptyState } from '@/components/shared/EmptyState';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  formatMinutes,
  formatDate,
  formatNumber,
  todayInZone,
  weekdayShort,
} from '@/lib/dates';
import { shiftDurationMinutes, shiftTimeLabel } from '@/lib/shifts/rules';
import type { Shift, ShiftAssignment } from '@/lib/supabase/types';

export function MyShiftsView({
  assignments,
  shifts,
  locale,
}: {
  assignments: ShiftAssignment[];
  shifts: Shift[];
  locale: string;
}) {
  const t = useTranslations('shifts');
  const today = todayInZone();

  const shiftById = new Map(shifts.map((shift) => [shift.id, shift]));
  const upcoming = assignments
    .filter((assignment) => assignment.work_date >= today)
    .sort((a, b) => a.work_date.localeCompare(b.work_date))
    .slice(0, 14);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-ink">
          {t('myShifts')}
        </h1>
        <p className="mt-1 text-sm text-muted">{t('myShiftsSubtitle')}</p>
      </div>

      {upcoming.length === 0 ? (
        <EmptyState
          icon={SlidersHorizontal}
          title={t('noShifts')}
          hint={t('noShiftsHint')}
        />
      ) : (
        <Card className="p-0">
          <CardHeader className="border-b border-rule">
            <CardTitle>{t('upcoming')}</CardTitle>
            <span className="text-xs font-semibold text-muted">
              {formatNumber(upcoming.length, locale)} {t('scheduled')}
            </span>
          </CardHeader>
          <ul className="divide-y divide-rule">
            {upcoming.map((assignment) => {
              const shift = shiftById.get(assignment.shift_id);
              const isToday = assignment.work_date === today;
              return (
                <li
                  key={assignment.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                      <span className="text-xs font-semibold">
                        {weekdayShort(assignment.work_date, locale)}
                      </span>
                      <span className="text-sm font-bold">
                        {formatNumber(Number(assignment.work_date.slice(8, 10)), locale)}
                      </span>
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-ink">
                          {shift?.name ?? '—'}
                        </p>
                        {isToday && <Badge variant="info">{t('today')}</Badge>}
                        {shift?.crosses_midnight && (
                          <Badge variant="default">
                            <Moon className="h-3 w-3" />
                            {t('overnight')}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-13 text-muted">
                        <span className="inline-flex items-center gap-1">
                          <Clock3 className="h-3.5 w-3.5" />
                          <bdi dir="ltr">{shift ? shiftTimeLabel(shift) : "—"}</bdi>
                        </span>
                        {shift && (
                          <span>
                            · {formatMinutes(shiftDurationMinutes(shift), locale)}
                          </span>
                        )}
                      </p>
                      {assignment.branch_id && (
                        <p className="mt-0.5 text-13 text-muted">
                          {t('branchAssigned')}
                        </p>
                      )}
                    </div>
                  </div>
                  <p className="flex items-center gap-1 text-xs font-bold text-brand-600">
                    <CalendarDays className="h-3.5 w-3.5" />
                    {formatDate(assignment.work_date, locale)}
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
