import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getDemoCompanyTodayData,
  type CompanyTodayData as DemoCompanyTodayData,
} from '@/lib/data/demo';
import {
  getCompanyTodayData as getLiveCompanyTodayData,
  type CompanyTodayData as LiveCompanyTodayData,
} from '@/lib/data/live.server';
import { ManagerDashboardView } from '@/components/dashboard/ManagerDashboardView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Manager dashboard (FR-6.1–6.5).
 * Demo Mode reads the local store; Live Mode reads
 * Supabase (RLS-scoped to the manager's company).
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
    const data = await getDemoCompanyTodayData();
    return <ManagerDashboardView mode="demo" data={data} locale={activeLocale} />;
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
          <p className="max-w-xs text-xs text-slate-400">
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
      data={data as DemoCompanyTodayData}
      locale={activeLocale}
    />
  );
}

async function getLiveCompanyTodayDataSafe(): Promise<LiveCompanyTodayData> {
  const { getMyProfile } = await import('@/lib/data/live.server');
  const profile = await getMyProfile();
  if (!profile?.company_id) {
    throw new Error('profile_missing');
  }
  return getLiveCompanyTodayData(profile.company_id);
}

export type { DemoCompanyTodayData };
