import { setRequestLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getCompany,
  getCompanyBranches,
  getMyProfile,
} from '@/lib/data/live.server';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoCompanySettings } from '@/components/demo/DemoScreens';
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
    return (
      <DemoScreen>
        <DemoCompanySettings />
      </DemoScreen>
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const company = await getCompany(profile.company_id);
    if (!company) throw new Error('company_missing');
    const branches = await getCompanyBranches(company.id);
    return (
      <SettingsView
        mode="live"
        company={company}
        branches={branches}
        whatsappConfigured={Boolean(
          process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID
        )}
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
              : 'Could not load settings'}
          </p>
        </Card>
      </div>
    );
  }
}