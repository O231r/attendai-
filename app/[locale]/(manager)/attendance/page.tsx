import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getCompanyTodayData as getLiveCompanyTodayData,
  getMyProfile,
} from '@/lib/data/live.server';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoCompanyAttendance } from '@/components/demo/DemoScreens';
import { AttendanceAdminView } from '@/components/attendance/AttendanceAdminView';
import {
  createClient,
  isSupabaseConfigured,
} from '@/lib/supabase/client';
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
    return (
      <DemoScreen rows={8}>
        <DemoCompanyAttendance />
      </DemoScreen>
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
        supabase={createBrowserClientIfConfigured()}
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

/** Same browser-client guard the dashboard page uses: null when
 *  Supabase is unconfigured, so the view simply stays static. */
function createBrowserClientIfConfigured() {
  if (!isSupabaseConfigured()) return null;
  try {
    return createClient();
  } catch {
    return null;
  }
}