import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoReports } from '@/components/demo/DemoScreens';
import { ReportsView } from '@/components/reports/ReportsView';
import {
  getCompany,
  getCompanyAiSettings,
  getCompanyAttendanceRange,
  getCompanyBreaksRange,
  getCompanyContracts,
  getCompanyEmployees,
  getCompanyLeaves,
  getCompanyPayslips,
  getMyProfile,
} from '@/lib/data/live.server';
import { todayInZone } from '@/lib/dates';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Reports in Excel and PDF (FR-5.10).
 *
 * The same one-year window as payroll: the report picker and date
 * range are client-side, so the data has to be there before the
 * first click.
 */
export default async function ReportsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const activeLocale = await getLocale();

  if (await isDemoMode()) {
    return (
      <DemoScreen rows={8}>
        <DemoReports />
      </DemoScreen>
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');

    const today = todayInZone();
    const from = oneYearBefore(today);

    const [company, employees, logs, leaves, contracts, payslips, breaks, aiSettings] =
      await Promise.all([
        getCompany(profile.company_id),
        getCompanyEmployees(profile.company_id),
        getCompanyAttendanceRange(profile.company_id, from, today),
        getCompanyLeaves(profile.company_id),
        getCompanyContracts(profile.company_id),
        getCompanyPayslips(profile.company_id, from, today),
        getCompanyBreaksRange(profile.company_id, from, today),
        getCompanyAiSettings(profile.company_id),
      ]);

    return (
      <ReportsView
        mode="live"
        employees={employees}
        logs={logs}
        leaves={leaves}
        breaks={breaks}
        contracts={contracts}
        payslips={payslips}
        weekendDays={company?.weekend_days ?? [5, 6]}
        companyName={company?.name ?? ''}
        locale={activeLocale}
        aiSettings={aiSettings}
        aiCompanyId={null}
        aiUserId={null}
        aiUserRole={null}
      />
    );
  } catch (e) {
    const message = (e as Error).message;
    return (
      <div className="py-10">
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <CloudOff className="h-8 w-8 text-slate-300" />
          <p className="text-sm font-bold text-slate-600">
            {message === 'SUPABASE_NOT_CONFIGURED'
              ? 'Live mode is not configured'
              : 'Could not load reports'}
          </p>
        </Card>
      </div>
    );
  }
}

function oneYearBefore(todayIso: string): string {
  const d = new Date(`${todayIso}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  return d.toISOString().slice(0, 10);
}
