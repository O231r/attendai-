import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoPayroll } from '@/components/demo/DemoScreens';
import { PayrollView } from '@/components/payroll/PayrollView';
import {
  getCompany,
  getCompanyAttendanceRange,
  getCompanyEmployees,
  getCompanyLeaves,
  getCompanyPayslips,
  getMyProfile,
} from '@/lib/data/live.server';
import { todayInZone } from '@/lib/dates';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Monthly payroll (FR-9.1, FR-9.2, FR-9.4).
 *
 * A year of attendance is fetched rather than one month, because the
 * manager can change the period on screen; a round trip per month
 * would make reviewing the year painful.
 */
export default async function PayrollPage({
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
        <DemoPayroll />
      </DemoScreen>
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');

    const today = todayInZone();
    const from = oneYearBefore(today);

    const [company, employees, logs, leaves, payslips] = await Promise.all([
      getCompany(profile.company_id),
      getCompanyEmployees(profile.company_id),
      getCompanyAttendanceRange(profile.company_id, from, today),
      getCompanyLeaves(profile.company_id),
      getCompanyPayslips(profile.company_id, from, today),
    ]);

    return (
      <PayrollView
        mode="live"
        employees={employees}
        logs={logs}
        leaves={leaves}
        payslips={payslips}
        weekendDays={company?.weekend_days ?? [5, 6]}
        companyName={company?.name ?? ''}
        companyNameAr={company?.name_ar ?? null}
        locale={activeLocale}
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
              : 'Could not load payroll'}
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
