import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import { getDemoCompanyContracts } from '@/lib/data/demo';
import {
  getCompanyContracts,
  getMyProfile,
} from '@/lib/data/live.server';
import { ContractsView } from '@/components/contracts/ContractsView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Contracts list (FR-8.1; renewal-alert cron is
 * Phase 3/FR-8.2).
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
    const contracts = await getDemoCompanyContracts();
    return (
      <ContractsView contracts={contracts} locale={activeLocale} />
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const contracts = await getCompanyContracts(profile.company_id);
    return (
      <ContractsView contracts={contracts} locale={activeLocale} />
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
