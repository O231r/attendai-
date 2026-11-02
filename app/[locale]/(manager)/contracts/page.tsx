import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getCompanyAiSettings,
  getCompanyContracts,
  getCompanyEmployees,
  getMyProfile,
} from '@/lib/data/live.server';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoCompanyContracts } from '@/components/demo/DemoScreens';
import { ContractsView } from '@/components/contracts/ContractsView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Contracts list with add/edit (FR-8.1; the renewal-alert cron
 * is Phase 3, but the 90/60/30/7-day badges are computed live).
 */
export default async function ContractsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const activeLocale = await getLocale();

  if (await isDemoMode()) {
    return (
      <DemoScreen rows={6}>
        <DemoCompanyContracts />
      </DemoScreen>
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const [contracts, employees, aiSettings] = await Promise.all([
      getCompanyContracts(profile.company_id),
      getCompanyEmployees(profile.company_id),
      getCompanyAiSettings(profile.company_id),
    ]);
    return (
      <ContractsView
        mode="live"
        serverContracts={contracts}
        locale={activeLocale}
        serverEmployees={employees}
        serverAiSettings={aiSettings}
        serverViewerRole={profile.role ?? 'employee'}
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
              : 'Could not load contracts'}
          </p>
        </Card>
      </div>
    );
  }
}