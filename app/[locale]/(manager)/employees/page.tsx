import { setRequestLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getCompanyEmployees,
  getMyProfile,
} from '@/lib/data/live.server';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoMyEmployees } from '@/components/demo/DemoScreens';
import { EmployeesView } from '@/components/employees/EmployeesView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Employee management (FR-7.1 list, FR-7.3 search, FR-1.4 add
 * and grant access).
 */
export default async function EmployeesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  if (await isDemoMode()) {
    return (
      <DemoScreen rows={8}>
        <DemoMyEmployees />
      </DemoScreen>
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const employees = await getCompanyEmployees(profile.company_id);
    return (
      <EmployeesView
        employees={employees}
        mode="live"
        viewerRole={(profile.role ?? 'employee') as
          | 'owner'
          | 'manager'
          | 'employee'}
        viewerId={profile.id}
      />
    );
  } catch (e) {
    const message = (e as Error).message;
    return (
      <div className="py-10">
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <CloudOff className="h-8 w-8 text-faint" />
          <p className="text-sm font-bold text-muted">
            {message === 'SUPABASE_NOT_CONFIGURED'
              ? 'Live mode is not configured'
              : 'Could not load employees'}
          </p>
        </Card>
      </div>
    );
  }
}