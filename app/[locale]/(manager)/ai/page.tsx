import { setRequestLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getCompanyAiAudit,
  getCompanyAiFlags,
  getCompanyAiSettings,
  getCompanyEmployees,
  getMyProfile,
} from '@/lib/data/live.server';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoAiFlags } from '@/components/demo/DemoScreens';
import { AiFlagsView } from '@/components/ai/AiFlagsView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

export default async function AiFlagsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  if (await isDemoMode()) {
    return (
      <DemoScreen rows={8}>
        <DemoAiFlags />
      </DemoScreen>
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const [flags, settings, audit, employees] = await Promise.all([
      getCompanyAiFlags(profile.company_id),
      getCompanyAiSettings(profile.company_id),
      getCompanyAiAudit(profile.company_id),
      getCompanyEmployees(profile.company_id),
    ]);
    return (
      <AiFlagsView
        mode="live"
        flags={flags}
        settings={settings}
        audit={audit}
        employeeNames={Object.fromEntries(
          employees.map((employee) => [
            employee.id,
            employee.full_name ?? employee.email ?? 'Employee',
          ])
        )}
        locale={locale}
      />
    );
  } catch (error) {
    return (
      <div className="py-10">
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <CloudOff className="h-8 w-8 text-slate-300" />
          <p className="text-sm font-bold text-slate-600">
            {(error as Error).message === 'SUPABASE_NOT_CONFIGURED'
              ? 'Live mode is not configured'
              : 'Could not load AI flags'}
          </p>
        </Card>
      </div>
    );
  }
}
