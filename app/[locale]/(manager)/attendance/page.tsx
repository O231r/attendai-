import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getCompanyAttendanceRange,
  getCompany,
  getCompanyEmployees,
  getMyProfile,
} from '@/lib/data/live.server';
import { todayInZone } from '@/lib/dates';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoCompanyAttendance } from '@/components/demo/DemoScreens';
import { AttendanceAdminView } from '@/components/attendance/AttendanceAdminView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Manager attendance. Defaults to today (company timezone);
 * ?from=YYYY-MM-DD&to=YYYY-MM-DD widens the range.
 */
export default async function ManagerAttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const activeLocale = await getLocale();
  const { from: fromParam, to: toParam } = await searchParams;

  if (await isDemoMode()) {
    return (
      <DemoScreen rows={8}>
        <DemoCompanyAttendance />
      </DemoScreen>
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const company = await getCompany(profile.company_id);
    if (!company) throw new Error('company_missing');
    const today = todayInZone(company.timezone);
    const isIsoDate = (v: string | undefined): v is string =>
      !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
    let from = isIsoDate(fromParam) ? fromParam : today;
    let to = isIsoDate(toParam) ? toParam : today;
    if (from > to) {
      const tmp = from;
      from = to;
      to = tmp;
    }
    const [employees, logs] = await Promise.all([
      getCompanyEmployees(profile.company_id),
      getCompanyAttendanceRange(profile.company_id, from, to),
    ]);
    return (
      <AttendanceAdminView
        mode="live"
        logs={logs}
        employees={employees}
        locale={activeLocale}
        initialFrom={from}
        initialTo={to}
      />
    );
  } catch (e) {
    const message = (e as Error).message;
    return (
      <div className="py-10">
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <CloudOff className="h-8 w-8 text-faint" />
          <p className="text-sm font-bold text-muted">
            {message === 'SUPABASE_NOT_CONFIGURED'
              ? 'Live mode is not configured'
              : 'Could not load attendance'}
          </p>
        </Card>
      </div>
    );
  }
}