import { setRequestLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getCompany,
  getCompanyBranches,
  getCompanyEmployees,
  getCompanyLeaves,
  getCompanyShiftsWithAssignments,
  getMyProfile,
} from '@/lib/data/live.server';
import { DemoScreen } from '@/components/demo/DemoScreen';
import { DemoManagerShifts } from '@/components/demo/DemoScreens';
import { ManagerShiftsView } from '@/components/shifts/ManagerShiftsView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';
import { addDaysIso, startOfWeekIso } from '@/lib/shifts/rules';
import { todayInZone } from '@/lib/dates';

/**
 * Manager weekly shift planner (Phase 3, FR-4.1–4.4).
 */
export default async function ManagerShiftsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  if (await isDemoMode()) {
    return (
      <DemoScreen rows={8}>
        <DemoManagerShifts />
      </DemoScreen>
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const company = await getCompany(profile.company_id);
    if (!company) throw new Error('company_missing');
    const weekStart = startOfWeekIso(todayInZone(company.timezone));
    const [employees, leaves, branches, shiftData] = await Promise.all([
      getCompanyEmployees(profile.company_id),
      getCompanyLeaves(profile.company_id),
      getCompanyBranches(profile.company_id),
      getCompanyShiftsWithAssignments(
        profile.company_id,
        addDaysIso(weekStart, -14),
        addDaysIso(weekStart, 35)
      ),
    ]);

    return (
      <ManagerShiftsView
        employees={employees}
        shifts={shiftData.shifts}
        assignments={shiftData.assignments}
        leaves={leaves}
        branches={branches}
        initialWeekStart={weekStart}
        weekendDays={company.weekend_days ?? [5, 6]}
      />
    );
  } catch (error) {
    const message = (error as Error).message;
    return (
      <div className="py-10">
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <CloudOff className="h-8 w-8 text-slate-300" />
          <p className="text-sm font-bold text-slate-600">
            {message === 'SUPABASE_NOT_CONFIGURED'
              ? 'Live mode is not configured'
              : 'Could not load the shift planner'}
          </p>
        </Card>
      </div>
    );
  }
}
