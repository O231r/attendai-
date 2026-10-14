import { setRequestLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getDemoMyTodayData,
  type MyTodayData,
} from '@/lib/data/demo';
import {
  getMyTodayData as getLiveMyTodayData,
  type MyTodayData as LiveMyTodayData,
} from '@/lib/data/live.server';
import { EmployeeHomeView } from '@/components/home/EmployeeHomeView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Employee home (FR-2.1, FR-4.2, FR-3.1).
 * Renders from the demo store or Supabase depending
 * on the `attendai_demo` cookie (Section 6).
 */
export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const demo = await isDemoMode();

  if (demo) {
    const data = await getDemoMyTodayData();
    return (
      <EmployeeHomeView
        mode="demo"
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

  let data: LiveMyTodayData | null = null;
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
          <p className="max-w-xs text-xs text-slate-400">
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

export type { MyTodayData };
