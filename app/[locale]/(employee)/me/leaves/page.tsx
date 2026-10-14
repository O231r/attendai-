import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import { getDemoMyLeaves } from '@/lib/data/demo';
import {
  getMyLeaves,
  getMyProfile,
} from '@/lib/data/live.server';
import { LeavesView } from '@/components/leaves/LeavesView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

async function getMyProfileSafe() {
  try {
    return await getMyProfile();
  } catch {
    return null;
  }
}

async function getDemoProfileSafe() {
  const { getDemoState } = await import('@/lib/demo/store');
  return getDemoState()?.profile ?? null;
}

/**
 * Employee leaves (FR-5.1): request form + history.
 */
export default async function LeavesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const activeLocale = await getLocale();

  if (await isDemoMode()) {
    const leaves = await getDemoMyLeaves();
    const balance = (await getDemoProfileSafe())?.leave_balance ?? null;
    return (
      <LeavesView
        mode="demo"
        leaves={leaves}
        locale={activeLocale}
        balance={balance}
      />
    );
  }

  try {
    const [leaves, profile] = await Promise.all([
      getMyLeaves(),
      getMyProfileSafe(),
    ]);
    return (
      <LeavesView
        mode="live"
        leaves={leaves}
        locale={activeLocale}
        balance={profile?.leave_balance ?? null}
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
              : 'Could not load leaves'}
          </p>
        </Card>
      </div>
    );
  }
}
