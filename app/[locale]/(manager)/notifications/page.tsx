import { setRequestLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getCompanyEmployees,
  getCompanyNotifications,
  getMyProfile,
} from '@/lib/data/live.server';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoCompanyNotifications } from '@/components/demo/DemoScreens';
import { NotificationsView } from '@/components/notifications/NotificationsView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

export default async function ManagerNotificationsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  if (await isDemoMode()) {
    return (
      <DemoScreen rows={6}>
        <DemoCompanyNotifications />
      </DemoScreen>
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const [notifications, employees] = await Promise.all([
      getCompanyNotifications(profile.company_id),
      getCompanyEmployees(profile.company_id),
    ]);
    return (
      <NotificationsView
        notifications={notifications}
        employeeNames={Object.fromEntries(
          employees.map((employee) => [
            employee.id,
            employee.full_name ?? employee.email ?? 'Employee',
          ])
        )}
        managerView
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
              : 'Could not load notifications'}
          </p>
        </Card>
      </div>
    );
  }
}
