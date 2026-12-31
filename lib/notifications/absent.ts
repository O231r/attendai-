import type { AttendanceLog, Employee } from '@/lib/supabase/types';

/**
 * Who is absent today, by the manager dashboard's own definition:
 * an active employee-role account with neither a check-in nor a
 * leave record for the day. (The dashboard tile derives the same
 * set arithmetically; this names its members.) Pure — shared by
 * the dashboard card, the server-side alert pass and the tests.
 */
export function computeAbsentEmployees<
  T extends Pick<Employee, 'id' | 'status' | 'role'>,
>(
  employees: T[],
  logsToday: Pick<AttendanceLog, 'employee_id' | 'check_in_at' | 'status'>[]
): T[] {
  const accounted = new Set(
    logsToday
      .filter((log) => log.check_in_at || log.status === 'leave')
      .map((log) => log.employee_id)
  );
  return employees.filter(
    (employee) =>
      employee.status === 'active' &&
      employee.role === 'employee' &&
      !accounted.has(employee.id)
  );
}
