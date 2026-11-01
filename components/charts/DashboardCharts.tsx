'use client';

/**
 * Charts for the manager dashboard (FR-6.4):
 * attendance trend, lateness by employee, overtime hours.
 *
 * Hand-rolled SVG rather than a charting library. The app needs
 * three simple shapes; every general-purpose library would add
 * hundreds of kilobytes to a PWA that also has to work offline,
 * and would then need its own RTL handling — which is exactly
 * where an Arabic chart library usually falls apart.
 *
 * All three share one visual language so the dashboard reads as
 * a set, not three unrelated widgets.
 */
import { useTranslations } from 'next-intl';
import { Clock, Flame, TrendingUp } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/shared/EmptyState';

export interface TrendPoint {
  /** ISO date — unique identity for the bar. */
  date: string;
  /** Short axis label, already localised by the caller. */
  label: string;
  present: number;
  absent: number;
}

export interface LatenessRow {
  employeeId: string;
  name: string;
  minutes: number;
}

export interface OvertimeRow {
  employeeId: string;
  name: string;
  hours: number;
}

export function DashboardCharts({
  trend,
  lateness,
  overtime,
}: {
  trend: TrendPoint[];
  lateness: LatenessRow[];
  overtime: OvertimeRow[];
}) {
  const t = useTranslations('charts');

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-brand-500" />
            {t('attendanceTrend')}
          </CardTitle>
        </CardHeader>
        {trend.length === 0 ? (
          <EmptyState icon={TrendingUp} title={t('noData')} />
        ) : (
          <StackedBars
            data={trend}
            presentLabel={t('present')}
            absentLabel={t('absent')}
            presentColor="bg-brand-500"
            absentColor="bg-rose-200"
          />
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-500" />
            {t('lateness')}
          </CardTitle>
        </CardHeader>
        <RankedBars
          rows={lateness.map((r) => ({
            key: r.employeeId,
            label: r.name,
            value: r.minutes,
          }))}
          unit={t('minutes')}
          colorClass="bg-amber-400"
          emptyTitle={t('noLateness')}
        />
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-rose-500" />
            {t('overtime')}
          </CardTitle>
        </CardHeader>
        <RankedBars
          rows={overtime.map((r) => ({
            key: r.employeeId,
            label: r.name,
            value: r.hours,
          }))}
          unit={t('hours')}
          colorClass="bg-rose-400"
          emptyTitle={t('noOvertime')}
        />
      </Card>
    </div>
  );
}

/** Present/absent per day, stacked. */
function StackedBars({
  data,
  presentLabel,
  absentLabel,
  presentColor,
  absentColor,
}: {
  data: TrendPoint[];
  presentLabel: string;
  absentLabel: string;
  presentColor: string;
  absentColor: string;
}) {
  const max = Math.max(
    1,
    ...data.map((d) => d.present + d.absent)
  );

  return (
    <div>
      <div className="flex items-end gap-1.5 overflow-x-auto pb-1 ps-1">
        {data.map((d) => {
          const total = d.present + d.absent;
          return (
            <div
              key={d.date}
              className="flex min-w-9 flex-1 flex-col items-center gap-1"
            >
              <span className="text-[10px] font-bold tabular-nums text-slate-500">
                {total || ''}
              </span>
              <div
                className="flex w-full flex-col-reverse justify-end overflow-hidden rounded-md"
                style={{ height: `${Math.max((total / max) * 120, total ? 6 : 2)}px` }}
              >
                {d.present > 0 ? (
                  <div
                    className={`w-full ${presentColor}`}
                    style={{ height: `${(d.present / total) * 100}%` }}
                  />
                ) : null}
                {d.absent > 0 ? (
                  <div
                    className={`w-full ${absentColor}`}
                    style={{ height: `${(d.absent / total) * 100}%` }}
                  />
                ) : null}
              </div>
              <span className="w-full truncate text-center text-[10px] font-semibold text-slate-500">
                {d.label}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-center gap-4 border-t border-slate-100 pt-3">
        <Swatch className={presentColor} label={presentLabel} />
        <Swatch className={absentColor} label={absentLabel} />
      </div>
    </div>
  );
}

/** Horizontal bars, longest first. */
function RankedBars({
  rows,
  unit,
  colorClass,
  emptyTitle,
}: {
  rows: { key: string; label: string; value: number }[];
  unit: string;
  colorClass: string;
  emptyTitle: string;
}) {
  const sorted = [...rows]
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
  const max = Math.max(1, ...sorted.map((r) => r.value));

  if (sorted.length === 0) {
    return <EmptyState icon={TrendingUp} title={emptyTitle} />;
  }

  return (
    <div className="space-y-2.5">
      {sorted.map((r) => (
        <div key={r.key} className="flex items-center gap-3">
          <span
            className="w-20 shrink-0 truncate text-xs font-semibold text-slate-600"
            title={r.label}
          >
            {r.label}
          </span>
          <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full ${colorClass}`}
              style={{ width: `${Math.max((r.value / max) * 100, 3)}%` }}
            />
          </div>
          <span className="w-16 shrink-0 text-end text-[11px] font-bold tabular-nums text-slate-500">
            {formatValue(r.value, unit)}
          </span>
        </div>
      ))}
    </div>
  );
}

function Swatch({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
      <span className={`h-2.5 w-2.5 rounded ${className}`} />
      {label}
    </span>
  );
}

function formatValue(value: number, unit: string): string {
  const n = Number.isInteger(value) ? value : Math.round(value * 10) / 10;
  return `${n} ${unit}`;
}