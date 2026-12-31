'use client';

/**
 * Manager dashboard view (FR-6.1–6.5).
 * Presentational — data comes from the page (live) or the
 * demo store (demo mode).
 */
import { useCallback, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { CalendarDays, ClipboardList, UserX, Users, Wallet } from 'lucide-react';
import {
  createClient,
  isSupabaseConfigured,
} from '@/lib/supabase/client';
import {
  DashboardTiles,
  type DashboardTilesData,
} from './DashboardTiles';
import { DayLane } from './DayLane';
import {
  AlertsPanel,
  PendingLeavesPanel,
  type AlertsData,
} from './AlertsPanel';
import { UnlinkedAccountsBanner } from './UnlinkedAccountsBanner';
import {
  DashboardCharts,
  type LatenessRow,
  type OvertimeRow,
  type TrendPoint,
} from '@/components/charts/DashboardCharts';
import { useDemo } from '@/lib/demo/context';
import { Link, useRouter } from '@/lib/navigation';
import { useLiveAttendance } from '@/lib/realtime/useLiveAttendance';
import { Avatar } from '@/components/shared/Avatar';
import { selectDemoCompanyTodayData } from '@/lib/data/demo';
import type { CompanyTodayData } from '@/lib/data/demo';
import {
  buildAttendanceTrend,
  buildLateness,
  buildOvertime,
  daysBefore,
} from '@/lib/analytics/attendance';
import { formatNumber, todayInZone, weekdayAxis } from '@/lib/dates';
import { computeAbsentEmployees } from '@/lib/notifications/absent';
import type { Employee, AttendanceLog } from '@/lib/supabase/types';

const QUICK_ACTION_CLASS =
  'group inline-flex h-11 items-center gap-1.5 rounded-xl bg-raised px-3.5 text-xs font-bold text-ink transition active:scale-[0.98] hover:bg-active';

export function ManagerDashboardView({
  mode,
  data: serverData,
  locale,
  history,
}: {
  mode: 'demo' | 'live';
  data: CompanyTodayData;
  locale: string;
  /** Last 30 days of attendance, for the charts. Live mode only
   *  supplies this; Demo Mode reads the store directly. */
  history?: { logs: AttendanceLog[]; employees: Employee[] };
}) {
  const t = useTranslations('dashboard');
  const tn = useTranslations('nav');
  const { demo } = useDemo();
  const router = useRouter();

  // The browser client is created HERE, in the client component
  // — never passed in from a Server Component. A SupabaseClient
  // instance handed through RSC props makes the serializer walk
  // its circular references until the server stack overflows
  // (RangeError: Maximum call stack size exceeded).
  const supabase = useMemo(() => {
    if (mode !== 'live' || !isSupabaseConfigured()) return null;
    try {
      return createClient();
    } catch {
      return null;
    }
  }, [mode]);

  // FR-6.1: a change on the wire triggers a refresh rather than a
  // local patch, so the tiles always match the database.
  const live = useLiveAttendance({
    mode,
    client: supabase,
    onChange: useCallback(() => router.refresh(), [router]),
  });

  const data: CompanyTodayData =
    mode === 'demo' && demo
      ? selectDemoCompanyTodayData(demo)
      : serverData;

  const source: { logs: AttendanceLog[]; employees: Employee[] } =
    mode === 'demo' && demo
      ? { logs: demo.attendance, employees: demo.employees }
      : (history ?? { logs: data.logs, employees: data.employees });

  const present = data.logs.filter(
    (l) => l.check_in_at && !l.check_out_at
  ).length;
  const late = data.logs.filter((l) => (l.late_minutes ?? 0) > 0).length;
  const onLeave = data.logs.filter((l) => l.status === 'leave').length;
  const activeEmployees = data.employees.filter(
    (e) => e.status === 'active' && e.role === 'employee'
  ).length;
  const absent = Math.max(
    0,
    activeEmployees -
      data.logs.filter((l) => l.check_in_at || l.status === 'leave').length
  );
  const onBreak = data.openBreaks.length;
  const absentEmployees = computeAbsentEmployees(data.employees, data.logs);

  const tiles: DashboardTilesData = {
    total: activeEmployees,
    present,
    late,
    absent,
    onBreak,
    onLeave,
  };

  const alerts: AlertsData = {
    lateLogs: data.logs.filter((l) => (l.late_minutes ?? 0) > 0),
    missedCheckouts: data.missedCheckouts,
    overLimitBreaks: data.openBreaks,
    expiringContracts: data.expiringContracts,
    pendingLeaves: data.pendingLeaves,
  };

  // FR-6.4. The seed only generates a week or two of history, so
  // the window is "the last 30 days" whatever exists inside it —
  // days with no rows simply show nobody present.
  const today = todayInZone();
  const since = daysBefore(today, 29);
  const trend: TrendPoint[] = buildAttendanceTrend(
    source.logs,
    source.employees,
    14,
    today,
    (iso) => weekdayAxis(iso, locale),
    data.company.weekend_days ?? [5, 6]
  );
  const lateness: LatenessRow[] = buildLateness(
    source.logs,
    source.employees,
    since
  ).map((r) => ({ employeeId: r.employeeId, name: r.name, minutes: r.value }));
  const overtime: OvertimeRow[] = buildOvertime(
    source.logs,
    source.employees,
    since
  ).map((r) => ({ employeeId: r.employeeId, name: r.name, hours: r.value }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-ink">{t('title')}</h1>
          <p className="mt-1 text-sm text-muted">
            {t('todayHeadline', {
              present,
              total: activeEmployees,
              late,
            })}
          </p>
        </div>
        <p className="flex min-w-0 items-center gap-2 text-xs font-semibold text-muted">
          <Avatar
            src={data.company.logo_url ?? null}
            name={data.company.name}
            id={data.company.id}
            size="xs"
            shape="square"
            className="bg-surface"
          />
          <span className="truncate">{data.company.name}</span>
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link href="/employees" className={QUICK_ACTION_CLASS}>
          <Users className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5" aria-hidden />
          {tn('employees')}
        </Link>
        <Link href="/leaves" className={QUICK_ACTION_CLASS}>
          <CalendarDays className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5" aria-hidden />
          {tn('leaves')}
          {data.pendingLeaves.length > 0 ? (
            <span className="rounded-full bg-neg-bg px-1.5 text-xs font-bold text-neg-ink">
              {formatNumber(data.pendingLeaves.length, locale)}
            </span>
          ) : null}
        </Link>
        <Link href="/payroll" className={QUICK_ACTION_CLASS}>
          <Wallet className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5" aria-hidden />
          {tn('payroll')}
        </Link>
        <Link href="/attendance" className={QUICK_ACTION_CLASS}>
          <ClipboardList className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5" aria-hidden />
          {tn('attendance')}
        </Link>
      </div>

      <DashboardTiles data={tiles} liveStatus={live.status} />

      {absentEmployees.length > 0 ? (
        <div className="flex items-start gap-3 rounded-3xl border border-negative/30 bg-neg-bg p-4">
          <UserX
            className="mt-0.5 h-5 w-5 shrink-0 text-negative"
            aria-hidden
          />
          <div>
            <p className="text-sm font-bold text-neg-ink">
              {t('absenceAlertTitle')}
            </p>
            <p className="mt-1 text-13 font-semibold text-ink">
              {t('absenceAlertBody')}{' '}
              {absentEmployees
                .map((e) => e.full_name ?? e.email ?? e.id.slice(0, 8))
                .join(locale === 'ar' ? '، ' : ', ')}
            </p>
            <Link
              href="/attendance"
              className="mt-1 inline-block text-13 font-bold text-data underline underline-offset-2"
            >
              {tn('attendance')}
            </Link>
          </div>
        </div>
      ) : null}

      <DayLane logs={data.logs} openBreaks={data.openBreaks} locale={locale} />

      {/* Housekeeping, not an emergency: it sits below the day, not
          above it. */}
      <UnlinkedAccountsBanner unlinked={data.unlinked} />

      <div
        className={
          data.pendingLeaves.length > 0
            ? 'grid grid-cols-1 items-start gap-5 xl:grid-cols-2'
            : ''
        }
      >
        <AlertsPanel data={alerts} />
        <PendingLeavesPanel
          data={alerts}
          mode={mode}
          locale={locale}
          onDecided={() => {
            // In live mode PendingLeavesPanel already called
            // router.refresh(); demo mode re-reads the
            // store. Nothing else to do here.
          }}
        />
      </div>

      <DashboardCharts
        trend={trend}
        lateness={lateness}
        overtime={overtime}
      />
    </div>
  );
}
