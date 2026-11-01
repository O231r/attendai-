import { setRequestLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import { getMyTodayData as getLiveMyTodayData } from '@/lib/data/live.server';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoEmployeeHome } from '@/components/demo/DemoScreens';
import { EmployeeHomeView } from '@/components/home/EmployeeHomeView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Employee home (FR-2.1, FR-4.2, FR-3.1).
 * In Demo Mode the data comes from the browser store, so
 * the screen renders through <DemoScreen> (Section 6).
 */
export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  if (await isDemoMode()) {
    return (
      <DemoScreen>
        <DemoEmployeeHome />
      </DemoScreen>
    );
  }

  let data = null;
  let loadError: string | null = null;
  try {
    data = await getLiveMyTodayData();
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
              : 'Could not load your data'}
          </p>
          <p className="max-w-xs text-xs text-slate-500">
            {loadError === 'SUPABASE_NOT_CONFIGURED'
              ? 'Ask your admin to add Supabase keys, or use the demo from the login page.'
              : loadError ?? 'Unexpected error'}
          </p>
        </Card>
      </div>
    );
  }

  return (
    <EmployeeHomeView
      mode="live"
      data={{
        profile: data.profile,
        company: data.company,
        shift: data.shift,
        branch: data.branch,
        log: data.log,
        openBreak: data.openBreak,
      }}
    />
  );
}
