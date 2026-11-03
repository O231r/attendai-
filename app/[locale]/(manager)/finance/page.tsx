import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import { getBills, getMyProfile, getPayrollLedger } from '@/lib/data/live.server';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoCompanyFinance } from '@/components/demo/DemoScreens';
import { FinanceView } from '@/components/finance/FinanceView';
import { PayrollLedger } from '@/components/finance/PayrollLedger';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Finance page — a normal route, never an iframe
 * (Spec Section 3 rule). Bills management (FR-9.3).
 */
export default async function FinancePage({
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
        <DemoCompanyFinance />
      </DemoScreen>
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const [bills, ledger] = await Promise.all([
      getBills(profile.company_id),
      getPayrollLedger(profile.company_id),
    ]);
    return (
      <>
        <FinanceView mode="live" bills={bills} locale={activeLocale} />
        <div className="mt-8">
          <PayrollLedger
            accounts={ledger.accounts}
            journal={ledger.journal}
            locale={activeLocale}
          />
        </div>
      </>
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
              : 'Could not load finance data'}
          </p>
        </Card>
      </div>
    );
  }
}