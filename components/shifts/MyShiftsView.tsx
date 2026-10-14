'use client';

/**
 * My shifts (read-only list — the weekly
 * planner with drag-and-drop is Phase 3, FR-4.1).
 */
import { useTranslations } from 'next-intl';
import { SlidersHorizontal } from 'lucide-react';
import { PhasePlaceholder } from '@/components/shared/PhasePlaceholder';
import { EmptyState } from '@/components/shared/EmptyState';
import { Card } from '@/components/ui/card';
import { formatDate } from '@/lib/dates';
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
  const td = useTranslations('dashboard');

  const shiftById = new Map(shifts.map((s) => [s.id, s]));
  const upcoming = assignments
    .filter((a) => a.work_date >= new Date().toISOString().slice(0, 10))
    .sort((a, b) => a.work_date.localeCompare(b.work_date))
    .slice(0, 14);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold text-slate-900">
        {t('title')}
      </h1>

      {upcoming.length === 0 ? (
        <EmptyState icon={SlidersHorizontal} title={t('noShifts')} />
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-slate-100">
            {upcoming.map((a) => {
              const shift = shiftById.get(a.shift_id);
              return (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-800">
                      {shift?.name ?? '—'}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-400">
                      {shift?.start_time?.slice(0, 5)} –{' '}
                      {shift?.end_time?.slice(0, 5)}
                      {shift?.crosses_midnight ? ' (+1)' : ''}
                    </p>
                  </div>
                  <p className="text-xs font-bold text-brand-600">
                    {formatDate(a.work_date, locale)}
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <PhasePlaceholder
        phase={td('phase3')}
        icon={SlidersHorizontal}
      />
    </div>
  );
}
