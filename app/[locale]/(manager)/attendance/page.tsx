import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  selectDemoCompanyTodayData,
} from '@/lib/data/demo';
import { getDemoState } from '@/lib/demo/store';
import {
  getCompanyTodayData as getLiveCompanyTodayData,
} from '@/lib/data/live.server';
import { getMyProfile } from '@/lib/data/live.server';
import { AttendanceAdminView } from '@/components/attendance/AttendanceAdminView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Manager attendance for today.
 */
export default async function ManagerAttendancePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const activeLocale = await getLocale();

  if (await isDemoMode()) {
    const s = getDemoState();
    const data = s ? selectDemoCompanyTodayData(s) : null;
    if (!data) throw new Error('DEMO_NOT_ACTIVE');
    return (
      <AttendanceAdminView
        logs={data.logs}
        employees={data.employees}
        locale={activeLocale}
      />
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const data = await getLiveCompanyTodayData(profile.company_id);
    return (
      <AttendanceAdminView
        logs={data.logs}
        employees={data.employees}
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
              : 'Could not load attendance'}
          </p>
        </Card>
      </div>
    );
  }
}
