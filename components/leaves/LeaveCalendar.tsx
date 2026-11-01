'use client';

/**
 * Month calendar of leave requests (Phase 3, FR-5.3).
 *
 * Shows approved leave in solid colour and pending requests with a
 * dashed border. Sunday-first to match the Saudi working week.
 */
import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { Employee, LeaveRequest } from '@/lib/supabase/types';

const TYPE_COLOR: Record<string, string> = {
  annual: 'bg-brand-100 text-brand-800',
  sick: 'bg-amber-100 text-amber-800',
  unpaid: 'bg-slate-100 text-slate-700',
  marriage: 'bg-emerald-100 text-emerald-800',
  bereavement: 'bg-slate-100 text-slate-700',
  maternity: 'bg-emerald-100 text-emerald-800',
  hajj: 'bg-cyan-100 text-cyan-800',
  exam: 'bg-violet-100 text-violet-800',
  other: 'bg-slate-100 text-slate-700',
};

function monthStartIso(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-01`;
}

function addDaysIso(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function LeaveCalendar({
  leaves,
  employees,
  locale,
}: {
  leaves: LeaveRequest[];
  employees: Employee[];
  locale: string;
}) {
  const t = useTranslations('leaves');
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1));
  });
  const employeeById = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee])),
    [employees]
  );
  const monthStart = monthStartIso(cursor);
  const firstWeekday = new Date(`${monthStart}T00:00:00Z`).getUTCDay();
  const gridStart = addDaysIso(monthStart, -firstWeekday);
  const days = Array.from({ length: 42 }, (_, index) =>
    addDaysIso(gridStart, index)
  );
  const monthLabel = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB',
    { month: 'long', year: 'numeric', timeZone: 'UTC' }
  ).format(cursor);
  const weekdayLabels = Array.from({ length: 7 }, (_, index) => {
    const date = addDaysIso(gridStart, index);
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA' : 'en-GB', {
      weekday: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${date}T00:00:00Z`));
  });
  const monthLeaves = leaves.filter(
    (leave) =>
      (leave.status === 'approved' || leave.status === 'pending') &&
      leave.start_date <= addDaysIso(monthStart, 41) &&
      leave.end_date >= monthStart
  );

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-800">{t('calendar')}</h2>
          <p className="text-xs text-slate-500">{t('calendarHint')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            onClick={() =>
              setCursor(
                new Date(
                  Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() - 1, 1)
                )
              )
            }
            aria-label={t('previousMonth')}
          >
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
          </Button>
          <span className="min-w-36 text-center text-sm font-semibold text-slate-700">
            {monthLabel}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            onClick={() =>
              setCursor(
                new Date(
                  Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1)
                )
              )
            }
            aria-label={t('nextMonth')}
          >
            <ChevronRight className="h-4 w-4 rtl:rotate-180" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              const now = new Date();
              setCursor(new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1)));
            }}
          >
            {t('thisMonth')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {weekdayLabels.map((label) => (
          <div
            key={label}
            className="pb-1 text-center text-[10px] font-bold uppercase tracking-wide text-slate-500"
          >
            {label}
          </div>
        ))}
        {days.map((date) => {
          const inMonth = date.slice(0, 7) === monthStart.slice(0, 7);
          const dayLeaves = monthLeaves.filter(
            (leave) => leave.start_date <= date && leave.end_date >= date
          );
          return (
            <div
              key={date}
              className={`min-h-20 rounded-xl border p-1.5 ${
                inMonth
                  ? 'border-slate-100 bg-white'
                  : 'border-transparent bg-slate-50/60 opacity-50'
              }`}
            >
              <p
                className={`text-[11px] font-bold ${
                  inMonth ? 'text-slate-500' : 'text-slate-300'
                }`}
              >
                {Number(date.slice(8, 10))}
              </p>
              <div className="mt-1 space-y-0.5">
                {dayLeaves.slice(0, 2).map((leave) => (
                  <span
                    key={leave.id}
                    className={`block truncate rounded-md px-1 py-0.5 text-[9px] font-semibold ${
                      TYPE_COLOR[leave.type] ?? TYPE_COLOR.other
                    } ${
                      leave.status === 'pending'
                        ? 'border border-dashed border-amber-400'
                        : ''
                    }`}
                    title={`${
                      employeeById.get(leave.employee_id)?.full_name ?? ''
                    } — ${t(leave.type)} — ${leave.start_date} → ${leave.end_date}`}
                  >
                    {employeeById.get(leave.employee_id)?.full_name ??
                      t('employee')}
                  </span>
                ))}
                {dayLeaves.length > 2 && (
                  <span className="block text-[9px] font-semibold text-slate-500">
                    +{dayLeaves.length - 2}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
        <Badge variant="success">{t('approved')}</Badge>
        <Badge variant="warning">{t('pending')}</Badge>
        <span>{t('calendarLegend')}</span>
      </div>
    </Card>
  );
}
