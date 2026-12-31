import { describe, expect, it } from 'vitest';
import { computeAbsentEmployees } from '@/lib/notifications/absent';
import type { AttendanceLog, Employee } from '@/lib/supabase/types';

function emp(
  id: string,
  role: Employee['role'] = 'employee',
  status: Employee['status'] = 'active'
): Employee {
  return { id, role, status } as unknown as Employee;
}

function log(
  employee_id: string,
  check_in_at: string | null,
  status: AttendanceLog['status']
): AttendanceLog {
  return { employee_id, check_in_at, status } as unknown as AttendanceLog;
}

describe('computeAbsentEmployees', () => {
  it('flags an active employee with no log today', () => {
    const absent = computeAbsentEmployees([emp('a'), emp('b')], [
      log('a', '2026-12-28T06:00:00Z', 'present'),
    ]);
    expect(absent.map((e) => e.id)).toEqual(['b']);
  });

  it('treats a leave record as accounted for', () => {
    const absent = computeAbsentEmployees([emp('a')], [
      log('a', null, 'leave'),
    ]);
    expect(absent).toEqual([]);
  });

  it('never flags managers, owners, or inactive accounts', () => {
    const absent = computeAbsentEmployees(
      [
        emp('boss', 'owner'),
        emp('mgr', 'manager'),
        emp('gone', 'employee', 'terminated'),
        emp('leave-now', 'employee', 'inactive'),
      ],
      []
    );
    expect(absent).toEqual([]);
  });

  it('still flags a holiday-only record, matching the tile formula', () => {
    const absent = computeAbsentEmployees([emp('a')], [
      log('a', null, 'holiday'),
    ]);
    expect(absent.map((e) => e.id)).toEqual(['a']);
  });
});
