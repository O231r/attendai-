import { setRequestLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import { getDemoBranches } from '@/lib/data/demo';
import {
  getCompanyBranches,
  getMyProfile,
} from '@/lib/data/live.server';
import { SettingsView } from '@/components/settings/SettingsView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Settings: company profile + branches
 * (FR-5.13 — full settings are Phase 2).
 */
export default async function SettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  if (await isDemoMode()) {
    const { getDemoState } = await import('@/lib/demo/store');
    const s = getDemoState();
    if (!s) throw new Error('DEMO_NOT_ACTIVE');
    const branches = await getDemoBranches();
    return (
      <SettingsView company={s.company} branches={branches} />
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const { getCompany } = await import('@/lib/data/live.server');
    const company = await getCompany(profile.company_id);
    if (!company) throw new Error('company_missing');
    const branches = await getCompanyBranches(company.id);
    return (
      <SettingsView company={company} branches={branches} />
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
              : 'Could not load settings'}
          </p>
        </Card>
      </div>
    );
  }
}
