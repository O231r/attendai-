import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getDemoMyContracts,
  getDemoMyPayslips,
} from '@/lib/data/demo';
import {
  getMyContracts,
  getMyPayslips,
  getMyProfile,
} from '@/lib/data/live.server';
import { ProfileView } from '@/components/profile/ProfileView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Employee profile (FR-7.2): personal info,
 * contract, leave balance, payslips.
 */
export default async function ProfilePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const activeLocale = await getLocale();

  if (await isDemoMode()) {
    const { getDemoState } = await import('@/lib/demo/store');
    const s = getDemoState();
    const [contracts, payslips] = await Promise.all([
      getDemoMyContracts(),
      getDemoMyPayslips(),
    ]);
    return (
      <ProfileView
        profile={s!.profile}
        contracts={contracts}
        payslips={payslips}
        locale={activeLocale}
      />
    );
  }

  try {
    const [profile, contracts, payslips] = await Promise.all([
      getMyProfile(),
      getMyContracts(),
      getMyPayslips(),
    ]);
    if (!profile) throw new Error('profile_missing');
    return (
      <ProfileView
        profile={profile}
        contracts={contracts}
        payslips={payslips}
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
              : 'Could not load your profile'}
          </p>
        </Card>
      </div>
    );
  }
}
