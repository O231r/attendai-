import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoManagerDashboard } from '@/components/demo/DemoScreens';
import {
  getCompanyTodayData as getLiveCompanyTodayData,
  getMyProfile,
  type CompanyTodayData as LiveCompanyTodayData,
} from '@/lib/data/live.server';
import { ManagerDashboardView } from '@/components/dashboard/ManagerDashboardView';
import {
  createClient,
  isSupabaseConfigured,
} from '@/lib/supabase/client';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Manager dashboard (FR-6.1–6.5).
 * Demo Mode reads the browser store through <DemoScreen>;
 * Live Mode reads Supabase (RLS-scoped to the manager's
 * company).
 */
export default async function DashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const activeLocale = await getLocale();

  if (await isDemoMode()) {
    return (
      <DemoScreen>
        <DemoManagerDashboard locale={activeLocale} />
      </DemoScreen>
    );
  }

  let data: LiveCompanyTodayData | null = null;
  let loadError: string | null = null;
  try {
    data = await getLiveCompanyTodayDataSafe();
  } catch (e) {
    loadError = (e as Error).message;
  }

  if (!data) {
    return (
      <div className="py-10">
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <CloudOff className="h-8 w-8 text-slate-300" />
          <p className="text-sm font-bold text-slate-600">
            {loadError === 'SUPABASE_NOT_CONFIGURED'
              ? 'Live mode is not configured'
              : 'Could not load the dashboard'}
          </p>
          <p className="max-w-xs text-xs text-slate-500">
            {loadError === 'SUPABASE_NOT_CONFIGURED'
              ? 'Ask your admin to add Supabase keys, or use the demo from the login page.'
              : (loadError ?? 'Unexpected error')}
          </p>
        </Card>
      </div>
    );
  }

  return (
    <ManagerDashboardView
      mode="live"
      data={data}
      locale={activeLocale}
      history={{ logs: data.logs, employees: data.employees }}
      supabase={createBrowserClientIfConfigured()}
    />
  );
}

/**
 * The Realtime socket needs a browser client. Returns null when
 * Supabase is not configured so the view can show "offline"
 * instead of throwing during render.
 */
function createBrowserClientIfConfigured() {
  if (!isSupabaseConfigured()) return null;
  try {
    return createClient();
  } catch {
    return null;
  }
}

async function getLiveCompanyTodayDataSafe(): Promise<LiveCompanyTodayData> {
  const profile = await getMyProfile();
  if (!profile?.company_id) {
    throw new Error('profile_missing');
  }
  return getLiveCompanyTodayData(profile.company_id);
}
