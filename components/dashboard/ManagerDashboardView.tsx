'use client';

/**
 * Manager dashboard view (FR-6.1–6.5).
 * Presentational — data comes from the page
 * (live) or the demo store (demo mode).
 */
import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DashboardTiles,
  type DashboardTilesData,
} from './DashboardTiles';
import { WhoIsHere } from './WhoIsHere';
import { AlertsPanel, type AlertsData } from './AlertsPanel';
import { UnlinkedAccountsBanner } from './UnlinkedAccountsBanner';
import {
  DashboardCharts,
  type LatenessRow,
  type OvertimeRow,
  type TrendPoint,
} from '@/components/charts/DashboardCharts';
import { useDemo } from '@/lib/demo/context';
import { useRouter } from '@/lib/navigation';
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
import { todayInZone, weekdayShort } from '@/lib/dates';
import type { Employee, AttendanceLog } from '@/lib/supabase/types';

export function ManagerDashboardView({
  mode,
  data: serverData,
  locale,
  history,
  supabase,
}: {
  mode: 'demo' | 'live';
  data: CompanyTodayData;
  locale: string;
  /** Last 30 days of attendance, for the charts. Live mode only
   *  supplies this; Demo Mode reads the store directly. */
  history?: { logs: AttendanceLog[]; employees: Employee[] };
  /** Browser Supabase client, for the Realtime subscription. */
  supabase?: SupabaseClient | null;
}) {
  const t = useTranslations('dashboard');
  const { demo } = useDemo();
  const router = useRouter();

  // FR-6.1: a change on the wire triggers a refresh rather than a
  // local patch, so the tiles always match the database.
  const live = useLiveAttendance({
    mode,
    client: supabase ?? null,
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

  const tiles: DashboardTilesData = {
    present,
    late,
    absent,
    onBreak,
    onLeave,
  };

  const whoRows = data.logs
    .filter((l) => l.check_in_at)
    .sort(
      (a, b) =>
        new Date(b.check_in_at!).getTime() -
        new Date(a.check_in_at!).getTime()
    )
    .map((log) => ({ log, employee: log.employee }));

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
    (iso) => weekdayShort(iso, locale),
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
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">
          {t('title')}
        </h1>
        <p className="mt-0.5 flex items-center gap-2 text-sm text-slate-500">
          <Avatar
            src={data.company.logo_url ?? null}
            name={data.company.name}
            id={data.company.id}
            size="xs"
            shape="square"
            className="bg-white"
          />
          {t('welcomeBack')} — {data.company.name}
        </p>
      </div>

      <UnlinkedAccountsBanner unlinked={data.unlinked} />

      <DashboardTiles data={tiles} liveStatus={live.status} />

      <div className="grid gap-5 xl:grid-cols-2">
        <WhoIsHere rows={whoRows} locale={locale} />
        <AlertsPanel
          data={alerts}
          mode={mode}
          locale={locale}
          onDecided={() => {
            // In live mode AlertsPanel already called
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
