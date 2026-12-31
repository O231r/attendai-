import { getTranslations } from 'next-intl/server';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { todayInZone } from '@/lib/dates';
import { computeAbsentEmployees } from './absent';
import { deliverToManagers } from './service';
import type { AttendanceLog, Employee } from '@/lib/supabase/types';

/**
 * Automatic absence alert (Live Mode).
 *
 * One combined in-app notification per company per day to its
 * active owners/managers, listing everyone who has no check-in
 * and no leave record today — the same definition the dashboard
 * tile uses. `dedupeKey` makes repeated calls (dashboard loads,
 * the daily cron) converge on that single notification.
 *
 * Called best-effort from the manager dashboard page and from
 * /api/cron/absence-alerts. Without service-role keys configured
 * it quietly does nothing; the dashboard card still shows the
 * same names.
 */
export async function ensureAbsenceAlerts(
  companyId: string,
  locale: string
): Promise<{ absent: number }> {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return { absent: 0 };
  }

  const supabase = createServiceRoleClient();
  const { data: company, error: companyError } = await supabase
    .from('companies')
    .select('id, timezone')
    .eq('id', companyId)
    .maybeSingle();
  if (companyError) throw new Error(companyError.message);
  if (!company) return { absent: 0 };

  const today = todayInZone(company.timezone ?? undefined);
  const [employeesRes, logsRes] = await Promise.all([
    supabase
      .from('employees')
      .select('*')
      .eq('company_id', companyId)
      .eq('status', 'active'),
    supabase
      .from('attendance_logs')
      .select('employee_id, check_in_at, status')
      .eq('company_id', companyId)
      .eq('work_date', today),
  ]);
  if (employeesRes.error) throw new Error(employeesRes.error.message);
  if (logsRes.error) throw new Error(logsRes.error.message);

  const absent = computeAbsentEmployees(
    (employeesRes.data ?? []) as Employee[],
    (logsRes.data ?? []) as Pick<
      AttendanceLog,
      'employee_id' | 'check_in_at' | 'status'
    >[]
  );
  if (absent.length === 0) return { absent: 0 };

  const t = await getTranslations({ locale, namespace: 'dashboard' });
  const names = absent
    .map((employee) => employee.full_name ?? employee.email ?? employee.id.slice(0, 8))
    .join(locale === 'ar' ? '، ' : ', ');

  await deliverToManagers({
    companyId,
    kind: 'absence_alert',
    title: t('absenceAlertTitle'),
    body: `${t('absenceAlertBody')} ${names}`,
    dedupeKey: `absence:${companyId}:${today}`,
    whatsapp: false,
  });

  return { absent: absent.length };
}
