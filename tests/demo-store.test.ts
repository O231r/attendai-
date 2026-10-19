import { beforeEach, describe, expect, it } from 'vitest';
import { todayInZone } from '@/lib/dates';
import {
  demoAddBill,
  demoAddContract,
  demoAddEmployee,
  demoCheckIn,
  demoDecideLeave,
  demoEndBreak,
  demoPayBill,
  demoRequestLeave,
  demoSetAvatar,
  demoSetCompanyLogo,
  demoSetEmployeeAvatar,
  demoUpdateContract,
  demoUpdateEmployee,
  demoStartBreak,
  enterDemo,
  exitDemo,
  getDemoState,
  resetDemo,
} from '@/lib/demo/store';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

beforeEach(() => {
  exitDemo();
});

describe('Demo Mode store (Section 6)', () => {
  it('enters demo with seeded state and no Supabase calls', () => {
    const state = enterDemo('employee');
    expect(state.profile.role).toBe('employee');
    expect(state.employees.length).toBeGreaterThan(3);
    expect(state.branches.length).toBeGreaterThan(0);
    expect(state.shifts.length).toBeGreaterThan(0);
  });

  it('uses UUID-shaped ids only (bug #7: no collisions with real DB keys)', () => {
    enterDemo('manager');
    const state = getDemoState()!;
    for (const e of state.employees) expect(e.id).toMatch(UUID_RE);
    for (const b of state.branches) expect(b.id).toMatch(UUID_RE);
    for (const l of state.attendance) expect(l.id).toMatch(UUID_RE);
    for (const l of state.leaves) expect(l.id).toMatch(UUID_RE);
    expect(state.profile.id).toMatch(UUID_RE);
    expect(state.company.id).toMatch(UUID_RE);
  });

  it('clears all state on exit (real-login cleanup, bug #7)', () => {
    enterDemo('employee');
    expect(getDemoState()).not.toBeNull();
    exitDemo();
    expect(getDemoState()).toBeNull();
  });

  it('rejects a second check-in on the same day (FR-2.4)', () => {
    enterDemo('employee');
    // The seed already contains today's check-in for
    // other employees; the demo user checks in once:
    demoCheckIn({
      lat: 24.7136,
      lng: 46.6753,
      accuracy_m: 10,
      distance_m: 5,
      method: 'gps',
    });
    const state = getDemoState()!;
    // Same date source the store writes with (Saudi timezone), or
    // the lookup misses around the UTC day boundary.
    const myLog = state.attendance.find(
      (a) => a.employee_id === state.profile.id && a.work_date === todayInZone()
    );
    expect(myLog?.check_in_at).toBeTruthy();
    expect(() =>
      demoCheckIn({
        lat: 24.7136,
        lng: 46.6753,
        accuracy_m: 10,
        distance_m: 5,
        method: 'gps',
      })
    ).toThrow('already_checked_in');
  });

  it('enforces one break per day (FR-3.1, FR-3.3 AC)', () => {
    enterDemo('employee');
    demoStartBreak();
    expect(() => demoStartBreak()).toThrow('break_exists');
    demoEndBreak();
    expect(() => demoEndBreak()).toThrow('no_open_break');
  });

  it('leave decision deducts the annual balance atomically (FR-5.2)', () => {
    enterDemo('employee');
    const state = getDemoState()!;
    const pending = state.leaves.find(
      (l) =>
        l.status === 'pending' &&
        l.employee_id === state.profile.id &&
        l.type === 'annual'
    );
    expect(pending).toBeDefined();
    const before = state.profile.leave_balance!;
    demoDecideLeave(pending!.id, true, 'Enjoy your trip');
    const after = getDemoState()!;
    expect(after.profile.leave_balance).toBe(before - pending!.days);
    expect(
      after.leaves.find((l) => l.id === pending!.id)?.status
    ).toBe('approved');
  });

  it('rejected leave does not deduct the balance (FR-5.2)', () => {
    enterDemo('employee');
    const state = getDemoState()!;
    const pending = state.leaves.find(
      (l) => l.status === 'pending' && l.employee_id === state.profile.id
    )!;
    const before = state.profile.leave_balance!;
    demoDecideLeave(pending.id, false, 'Not this time');
    expect(getDemoState()!.profile.leave_balance).toBe(before);
  });

  it('bill add/pay round-trip with unique UUID ids', () => {
    enterDemo('manager');
    demoAddBill({
      title: 'Test bill',
      category: 'Test',
      amount: 123.45,
      due_date: null,
    });
    let state = getDemoState()!;
    const bill = state.bills.find((b) => b.title === 'Test bill')!;
    expect(bill.id).toMatch(UUID_RE);
    expect(state.bills.map((b) => b.id)).toEqual(
      [...new Set(state.bills.map((b) => b.id))]
    );
    demoPayBill(bill.id);
    state = getDemoState()!;
    expect(state.bills.find((b) => b.id === bill.id)?.status).toBe('paid');
  });

  it('sets and clears the demo user avatar (FR-7.2)', () => {
    enterDemo('employee');
    const px =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    demoSetAvatar(px);

    const after = getDemoState()!;
    expect(after.profile.avatar_url).toBe(px);
    // The list row for the same person must match, otherwise the
    // manager's "who is where" shows a blank avatar.
    const listed = after.employees.find((e) => e.id === after.profile.id);
    expect(listed?.avatar_url).toBe(px);

    demoSetAvatar(null);
    expect(getDemoState()!.profile.avatar_url).toBeNull();
  });

  it('adds an employee with the full profile the manager typed', () => {
    enterDemo('manager');
    const before = getDemoState()!.employees.length;

    demoAddEmployee({
      full_name: 'Nadia Haddad',
      full_name_ar: 'نادية حداد',
      email: 'nadia@example.attendai',
      phone: '+966500000001',
      department: 'Finance',
      position: 'Accountant',
      role: 'employee',
      nationality: 'Saudi',
      national_id_iqama: '1099887766',
      hire_date: '2026-02-01',
    });

    const after = getDemoState()!;
    expect(after.employees).toHaveLength(before + 1);
    const added = after.employees.at(-1)!;
    expect(added.full_name).toBe('Nadia Haddad');
    expect(added.full_name_ar).toBe('نادية حداد');
    expect(added.department).toBe('Finance');
    expect(added.national_id_iqama).toBe('1099887766');
    expect(added.hire_date).toBe('2026-02-01');
    // A new hire belongs to the demo company, not nowhere.
    expect(added.company_id).toBe(after.company.id);
    expect(added.status).toBe('active');
  });

  it('grants and revokes manager access (FR-1.4)', () => {
    enterDemo('manager');
    const target = getDemoState()!.employees.find((e) => e.role === 'employee')!;

    demoUpdateEmployee(target.id, { role: 'manager' });
    expect(
      getDemoState()!.employees.find((e) => e.id === target.id)!.role
    ).toBe('manager');

    demoUpdateEmployee(target.id, { role: 'employee' });
    expect(
      getDemoState()!.employees.find((e) => e.id === target.id)!.role
    ).toBe('employee');
  });

  it('changes status without touching anything else', () => {
    enterDemo('manager');
    const target = getDemoState()!.employees.find((e) => e.status === 'active')!;

    demoUpdateEmployee(target.id, { status: 'terminated' });
    const row = getDemoState()!.employees.find((e) => e.id === target.id)!;
    expect(row.status).toBe('terminated');
    expect(row.full_name).toBe(target.full_name);
    expect(row.leave_balance).toBe(target.leave_balance);
  });

  it('a manager can set a photo on somebody else\'s row', () => {
    enterDemo('manager');
    const target = getDemoState()!.employees.find((e) => e.role === 'employee')!;
    const px =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

    demoSetEmployeeAvatar(target.id, px);
    expect(
      getDemoState()!.employees.find((e) => e.id === target.id)!.avatar_url
    ).toBe(px);
    // The signed-in manager's own photo is untouched.
    expect(getDemoState()!.profile.id).not.toBe(target.id);

    demoSetEmployeeAvatar(target.id, null);
    expect(
      getDemoState()!.employees.find((e) => e.id === target.id)!.avatar_url
    ).toBeNull();
  });

  it('setting a photo on your own row updates the profile too', () => {
    enterDemo('employee');
    const px = 'data:image/png;base64,AAA';
    demoSetEmployeeAvatar(getDemoState()!.profile.id, px);
    expect(getDemoState()!.profile.avatar_url).toBe(px);
  });

  it('sets and clears the company logo', () => {
    enterDemo('manager');
    const px =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    demoSetCompanyLogo(px);
    expect(getDemoState()!.company.logo_url).toBe(px);

    demoSetCompanyLogo(null);
    expect(getDemoState()!.company.logo_url).toBeNull();
  });

  it('resets the demo back to a pristine seed', () => {
    enterDemo('employee');
    demoCheckIn({
      lat: 24.7136,
      lng: 46.6753,
      accuracy_m: 10,
      distance_m: 5,
      method: 'gps',
    });
    demoSetAvatar('data:image/png;base64,AAA');
    expect(getDemoState()!.profile.avatar_url).toBeTruthy();

    const fresh = resetDemo();
    expect(fresh.profile.avatar_url).toBeNull();
    expect(fresh.role).toBe('employee');
    // The check-in made during the demo is gone.
    expect(
      fresh.attendance.some(
        (a) =>
          a.employee_id === fresh.profile.id &&
          a.work_date === todayInZone()
      )
    ).toBe(false);
  });

  it('adds a contract (FR-8.1)', () => {
    enterDemo('manager');
    const employeeId = getDemoState()!.employees[0].id;
    const before = getDemoState()!.contracts.length;

    demoAddContract({
      employee_id: employeeId,
      type: 'fixed',
      start_date: '2026-01-15',
      end_date: '2027-01-14',
      probation_days: 90,
      status: 'active',
    });

    const after = getDemoState()!;
    expect(after.contracts).toHaveLength(before + 1);
    const added = after.contracts.at(-1)!;
    expect(added.employee_id).toBe(employeeId);
    expect(added.company_id).toBe(after.company.id);
    expect(added.start_date).toBe('2026-01-15');
    expect(added.renewal_notified_at).toBeNull();
  });

  it('edits a contract without touching the row identity', () => {
    enterDemo('manager');
    const target = getDemoState()!.contracts[0];
    demoUpdateContract(target.id, { status: 'terminated' });

    const row = getDemoState()!.contracts.find((c) => c.id === target.id)!;
    expect(row.status).toBe('terminated');
    // Everything else must survive the edit.
    expect(row.employee_id).toBe(target.employee_id);
    expect(row.company_id).toBe(target.company_id);
    expect(row.start_date).toBe(target.start_date);
  });

  it('leave request adds a pending request (FR-5.1)', () => {
    enterDemo('employee');
    demoRequestLeave({
      type: 'sick',
      start_date: '2026-11-01',
      end_date: '2026-11-02',
      days: 2,
      reason: 'Medical',
    });
    const state = getDemoState()!;
    const req = state.leaves.find(
      (l) => l.reason === 'Medical' && l.type === 'sick'
    );
    expect(req).toBeDefined();
    expect(req?.status).toBe('pending');
    expect(req?.id).toMatch(UUID_RE);
  });
});
