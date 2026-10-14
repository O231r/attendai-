import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import {
  getDemoShiftAssignments,
  getDemoShifts,
} from '@/lib/data/demo';
import {
  getCompanyShiftsWithAssignments,
  getMyProfile,
} from '@/lib/data/live.server';
import { MyShiftsView } from '@/components/shifts/MyShiftsView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Employee shifts (read-only this week; the
 * planner is Phase 3 / FR-4.1).
 */
export default async function ShiftsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const activeLocale = await getLocale();

  if (await isDemoMode()) {
    const [assignments, shifts] = await Promise.all([
      getDemoShiftAssignments(),
      getDemoShifts(),
    ]);
    return (
      <MyShiftsView
        assignments={assignments}
        shifts={shifts}
        locale={activeLocale}
      />
    );
  }

  try {
    const profile = await getMyProfile();
    if (!profile?.company_id) throw new Error('profile_missing');
    const { assignments, shifts } =
      await getCompanyShiftsWithAssignments(profile.company_id);
    return (
      <MyShiftsView
        assignments={assignments.filter(
          (a) => a.employee_id === profile.id
        )}
        shifts={shifts}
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
              : 'Could not load shifts'}
          </p>
        </Card>
      </div>
    );
  }
}
