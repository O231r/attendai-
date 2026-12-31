'use client';

/**
 * The day lane (FR-6.2) — the signature element of the live board.
 *
 * Every shift worked today is one strip on a shared hour scale:
 * clock-in to clock-out in the data hue, an open break hatched over it,
 * the minutes someone should already have been at work marked in the
 * notice ink. The list it replaces said "08:12, 40 m"; this says what
 * the shape of the day was, which is the thing a manager actually reads.
 */
import { useTranslations } from 'next-intl';
import { Clock } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar } from '@/components/shared/Avatar';
import { formatTime } from '@/lib/dates';
import { useHourCycle } from '@/lib/timeFormat';
import { cn } from '@/lib/utils';
import type { AttendanceLog, BreakRow, Employee } from '@/lib/supabase/types';

const HOUR = 3_600_000;
const MINUTE = 60_000;
const HATCH =
  'repeating-linear-gradient(135deg, rgba(21,24,27,0.55) 0 2px, rgba(21,24,27,0) 2px 6px)';

/* Leading and trailing columns are shared with the hour ruler so the
   scale lands exactly above the strips. */
const NAME_COL = 'w-20 shrink-0 sm:w-36';
const TRAIL_COL = 'w-16 shrink-0 sm:w-[4.5rem]';

interface Lane {
  key: string;
  name: string;
  avatarUrl: string | null;
  employeeId: string;
  checkInAt: string;
  checkOutAt: string | null;
  from: number;
  to: number;
  open: boolean;
  lateMinutes: number;
  breakFrom: number | null;
  distance: number | null;
}

export function DayLane({
  logs,
  openBreaks,
  locale,
}: {
  /** Today's attendance rows; only those with a clock-in draw a lane. */
  logs: (AttendanceLog & { employee: Employee | null })[];
  openBreaks: (BreakRow & { employee: Employee | null })[];
  locale: string;
}) {
  const t = useTranslations('dashboard');
  const tc = useTranslations('common');
  const hourCycle = useHourCycle();
  const now = Date.now();

  const breakByEmployee = new Map<string, number>();
  for (const b of openBreaks) {
    const started = new Date(b.started_at).getTime();
    const seen = breakByEmployee.get(b.employee_id);
    if (seen === undefined || started < seen) {
      breakByEmployee.set(b.employee_id, started);
    }
  }

  const lanes: Lane[] = logs
    .filter((l) => l.check_in_at)
    .map((l) => {
      const from = new Date(l.check_in_at!).getTime();
      const closed = l.check_out_at
        ? new Date(l.check_out_at).getTime()
        : null;
      return {
        key: l.id,
        name: l.employee?.full_name ?? t('noName'),
        avatarUrl: l.employee?.avatar_url ?? null,
        employeeId: l.employee_id,
        checkInAt: l.check_in_at!,
        checkOutAt: l.check_out_at ?? null,
        from,
        to: Math.max(closed ?? now, from),
        open: closed === null,
        lateMinutes: l.late_minutes ?? 0,
        breakFrom: breakByEmployee.get(l.employee_id) ?? null,
        distance: l.distance_m ?? null,
      };
    })
    .sort((a, b) => a.from - b.from);

  if (lanes.length === 0) {
    return (
      <Card className="p-0">
        <CardHeader className="p-5 pb-3">
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-muted" />
            {t('dayLane')}
          </CardTitle>
        </CardHeader>
        <p className="px-5 pb-5 text-sm text-muted">{t('laneEmpty')}</p>
      </Card>
    );
  }

  // Whole hours on the axis, and never narrower than three, so a single
  // short shift still reads as a lane rather than a dash.
  let first = Math.min(
    ...lanes.map((l) => Math.min(l.from - l.lateMinutes * MINUTE, l.from))
  );
  let last = Math.max(now, ...lanes.map((l) => l.to));
  if (last - first < 3 * HOUR) {
    const mid = (first + last) / 2;
    first = mid - 1.5 * HOUR;
    last = mid + 1.5 * HOUR;
  }
  const scaleStart = Math.floor(first / HOUR) * HOUR;
  const scaleEnd = Math.ceil(last / HOUR) * HOUR;
  const span = Math.max(scaleEnd - scaleStart, HOUR);
  const pct = (ms: number) =>
    Math.min(100, Math.max(0, ((ms - scaleStart) / span) * 100));

  const step = span / HOUR > 10 ? 3 : span / HOUR > 6 ? 2 : 1;
  const ticks: number[] = [];
  for (let ms = scaleStart; ms <= scaleEnd; ms += step * HOUR) {
    ticks.push(ms);
  }

  const onTheClock = lanes.filter((l) => l.open).length;

  function describe(lane: Lane): string {
    const from = formatTime(lane.checkInAt, locale, undefined, hourCycle);
    const base = lane.open
      ? t('laneSpanOpen', { from })
      : t('laneSpan', { from, to: formatTime(lane.checkOutAt, locale, undefined, hourCycle) });
    const late =
      lane.lateMinutes > 0
        ? ` — ${t('lateSuffix', { minutes: lane.lateMinutes })}`
        : '';
    return `${base}${late}`;
  }

  return (
    <Card className="p-0">
      <CardHeader className="flex flex-row items-center justify-between gap-3 p-5 pb-3">
        <CardTitle className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-muted" />
          {t('dayLane')}
        </CardTitle>
        <p className="text-xs font-semibold tabular-nums text-muted">
          {t('laneCount', { count: onTheClock })}
        </p>
      </CardHeader>

      <div className="flex items-center gap-3 px-5" aria-hidden="true">
        <span className="h-7 w-7 shrink-0" />
        <span className={NAME_COL} />
        <div className="relative h-4 min-w-0 flex-1">
          {ticks.map((ms, i) => (
            <span
              key={ms}
              className={cn(
                'absolute top-0 w-12 -ms-6 text-center text-xs tabular-nums text-faint',
                // Half the axis is enough room on a phone; the first
                // and last hour always stay, so the scale is bounded.
                i % 2 === 1 && 'hidden sm:inline'
              )}
              style={{ insetInlineStart: `${pct(ms)}%` }}
            >
              {formatTime(new Date(ms).toISOString(), locale, undefined, hourCycle)}
            </span>
          ))}
        </div>
        <span className={TRAIL_COL} />
      </div>

      <ul className="mt-1 divide-y divide-rule border-t border-rule">
        {lanes.map((lane) => {
          const lateStart = pct(lane.from - lane.lateMinutes * MINUTE);
          const laneStart = pct(lane.from);
          const laneEnd = pct(lane.to);
          const breakStart =
            lane.breakFrom === null ? null : pct(lane.breakFrom);
          return (
            <li key={lane.key} className="flex items-center gap-3 px-5 py-2">
              <Avatar
                src={lane.avatarUrl}
                name={lane.name}
                id={lane.employeeId}
                size="xs"
              />
              <div className={NAME_COL}>
                <p className="truncate text-sm font-semibold text-ink">
                  {lane.name}
                </p>
                <p className="text-13 tabular-nums text-faint">
                  {formatTime(lane.checkInAt, locale, undefined, hourCycle)}
                  {lane.distance != null ? (
                    <>
                      {' · '}
                      {tc('meters', { value: Math.round(lane.distance) })}
                    </>
                  ) : null}
                </p>
              </div>
              <div
                className="relative h-5 min-w-0 flex-1 overflow-hidden rounded-md bg-raised"
                role="img"
                aria-label={describe(lane)}
              >
                {lane.lateMinutes > 0 ? (
                  <span
                    className="absolute inset-y-0 bg-note-ink"
                    style={{
                      insetInlineStart: `${lateStart}%`,
                      width: `${Math.max(laneStart - lateStart, 0.6)}%`,
                    }}
                  />
                ) : null}
                <span
                  className="absolute inset-y-0 rounded-sm bg-gradient-to-r from-brand-500 to-brand-600 shadow-sm"
                  style={{
                    insetInlineStart: `${laneStart}%`,
                    width: `${Math.max(laneEnd - laneStart, 1)}%`,
                  }}
                />
                {breakStart !== null ? (
                  <span
                    className="absolute inset-y-0 rounded-sm bg-brand-200"
                    style={{
                      insetInlineStart: `${breakStart}%`,
                      width: `${Math.max(laneEnd - breakStart, 1)}%`,
                      backgroundImage: HATCH,
                    }}
                  />
                ) : null}
                {lane.open ? (
                  <>
                    <span
                      className="absolute inset-y-0 w-px bg-ink/40"
                      style={{ insetInlineStart: `${pct(now)}%` }}
                      aria-hidden="true"
                    />
                    <span
                      className="absolute top-1/2 h-2 w-2 -translate-x-1/2 rtl:translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full bg-data"
                      style={{ insetInlineStart: `${pct(now)}%` }}
                      aria-hidden="true"
                    />
                  </>
                ) : null}
              </div>
              <p
                className={cn(
                  cn(TRAIL_COL, 'text-end text-xs font-semibold'),
                  !lane.open
                    ? 'text-muted'
                    : lane.breakFrom !== null
                      ? 'text-note-ink'
                      : 'text-data'
                )}
              >
                {lane.open
                  ? lane.breakFrom !== null
                    ? t('onBreak')
                    : t('stillWorking')
                  : t('out')}
              </p>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-4 border-t border-rule px-5 py-3">
        <Legend swatch="bg-gradient-to-r from-brand-500 to-brand-600" label={t('stillWorking')} />
        <Legend swatch="bg-brand-200" hatch label={t('onBreak')} />
        <Legend swatch="bg-note-ink" label={t('late')} />
      </div>
    </Card>
  );
}

function Legend({
  swatch,
  label,
  hatch,
}: {
  swatch: string;
  label: string;
  hatch?: boolean;
}) {
  return (
    <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
      <span
        className={cn('h-2.5 w-2.5 rounded-sm', swatch)}
        style={hatch ? { backgroundImage: HATCH } : undefined}
      />
      {label}
    </span>
  );
}
