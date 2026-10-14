import { setRequestLocale } from 'next-intl/server';
import { getLocale } from 'next-intl/server';
import { isDemoMode } from '@/lib/data';
import { getDemoMyAttendance } from '@/lib/data/demo';
import { getMyAttendance } from '@/lib/data/live.server';
import { AttendanceHistoryView } from '@/components/attendance/AttendanceHistoryView';
import { Card } from '@/components/ui/card';
import { CloudOff } from 'lucide-react';

/**
 * Employee attendance history (read-only).
 */
export default async function AttendancePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const activeLocale = await getLocale();

  if (await isDemoMode()) {
    const logs = await getDemoMyAttendance();
    return <AttendanceHistoryView logs={logs} locale={activeLocale} />;
  }

  try {
    const logs = await getMyAttendance();
    return <AttendanceHistoryView logs={logs} locale={activeLocale} />;
  } catch (e) {
    const message = (e as Error).message;
    return (
      <div className="py-10">
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <CloudOff className="h-8 w-8 text-slate-300" />
          <p className="text-sm font-bold text-slate-600">
            {message === 'SUPABASE_NOT_CONFIGURED'
              ? 'Live mode is not configured'
              : 'Could not load attendance'}
          </p>
        </Card>
      </div>
    );
  }
}
