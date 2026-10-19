'use client';

/**
 * Manager dashboard view (FR-6.1–6.5).
 * Presentational — data comes from the page
 * (live) or the demo store (demo mode).
 */
import { useTranslations } from 'next-intl';
import { LayoutDashboard } from 'lucide-react';
import {
  DashboardTiles,
  type DashboardTilesData,
} from './DashboardTiles';
import { WhoIsHere } from './WhoIsHere';
import { AlertsPanel, type AlertsData } from './AlertsPanel';
import { UnlinkedAccountsBanner } from './UnlinkedAccountsBanner';
import { useDemo } from '@/lib/demo/context';
import { Avatar } from '@/components/shared/Avatar';
import { selectDemoCompanyTodayData } from '@/lib/data/demo';
import type { CompanyTodayData } from '@/lib/data/demo';

export function ManagerDashboardView({
  mode,
  data: serverData,
  locale,
}: {
  mode: 'demo' | 'live';
  data: CompanyTodayData;
  locale: string;
}) {
  const t = useTranslations('dashboard');
  const { demo } = useDemo();

  const data: CompanyTodayData =
    mode === 'demo' && demo
      ? selectDemoCompanyTodayData(demo)
      : serverData;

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

      <DashboardTiles data={tiles} />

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

      <p className="flex items-center gap-2 text-[11px] text-slate-400">
        <LayoutDashboard className="h-3.5 w-3.5" />
        {t('chartsPhase2')}
      </p>
    </div>
  );
}
