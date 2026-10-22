import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getCompanyEmployees,
  getCompanyLeaves,
  getMyProfile,
} from '@/lib/data/live.server';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoCompanyLeaves } from '@/components/demo/DemoScreens';
import { ManagerLeavesView } from '@/components/leaves/ManagerLeavesView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Manager leave approvals (FR-5.2, FR-5.4).
 */
export default async function ManagerLeavesPage({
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
        <DemoCompanyLeaves />
      </DemoScreen>
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const [leaves, employees] = await Promise.all([
      getCompanyLeaves(profile.company_id),
      getCompanyEmployees(profile.company_id),
    ]);
    return (
      <ManagerLeavesView
        mode="live"
        leaves={leaves}
        employees={employees}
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
              : 'Could not load leave requests'}
          </p>
        </Card>
      </div>
    );
  }
}