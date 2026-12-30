import { beforeEach, describe, expect, it } from 'vitest';
import { todayInZone } from '@/lib/dates';
import {
  demoAddBill,
  demoAddContract,
  demoAddEmployee,
  demoApprovePayroll,
  demoCheckIn,
  demoDecideLeave,
  demoEndBreak,
  demoGeneratePayroll,
  demoPayBill,
  demoPayPayroll,
  demoRequestLeave,
  demoSetAvatar,
  demoSetCompanyLogo,
  demoSetEmployeeAvatar,
  demoRemoveEmployee,
  demoSetPayslipStatus,
  demoTerminateEmployee,
  demoUpdateBranch,
  demoUpdateCompany,
  demoUpdateContract,
  demoUpdateEmployee,
  demoStartBreak,
  enterDemo,
  exitDemo,
  getDemoState,
  isStaleDemoState,
  resetDemo,
  updateDemo,
} from '@/lib/demo/store';
import { DEMO_SEED_VERSION } from '@/lib/demo/seed';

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

describe('Demo payroll store (FR-9.1)', () => {
  const PERIOD = '2026-03-01';

  function row(employeeId: string, net: number) {
    return {
      employee_id: employeeId,
      base: 6000,
      allowances: 2000,
      overtime: 0,
      deductions: 0,
      gosi_employee: 731.25,
      net,
      present_days: 21,
      absent_days: 0,
      unpaid_leave_days: 0,
      overtime_hours: 0,
    };
  }

  it('creates a draft per employee for the month', () => {
    enterDemo('manager');
    const state = getDemoState()!;
    const [a, b] = state.employees;

    demoGeneratePayroll(PERIOD, [row(a.id, 7268.75), row(b.id, 7268.75)]);

    const drafts = getDemoState()!.payslips.filter(
      (p) => p.period_month === PERIOD
    );
    expect(drafts).toHaveLength(2);
    expect(drafts.every((p) => p.status === 'draft')).toBe(true);
    expect(drafts.every((p) => p.company_id === state.company.id)).toBe(true);
    expect(drafts.every((p) => UUID_RE.test(p.id))).toBe(true);
  });

  it('regenerates drafts but never rewrites a paid payslip', () => {
    enterDemo('manager');
    const state = getDemoState()!;
    // The seed already has one paid payslip for last month.
    const paid = state.payslips.find((p) => p.status === 'paid')!;
    expect(paid).toBeDefined();

    demoGeneratePayroll(paid.period_month, [
      row(paid.employee_id, 1),
      row(state.employees[0].id, 2),
    ]);

    const after = getDemoState()!.payslips.filter(
      (p) => p.period_month === paid.period_month
    );
    const kept = after.find((p) => p.id === paid.id)!;
    expect(kept.status).toBe('paid');
    expect(Number(kept.net)).toBe(Number(paid.net));
  });

  it('updates an existing draft rather than duplicating it', () => {
    enterDemo('manager');
    const employeeId = getDemoState()!.employees[0].id;
    demoGeneratePayroll(PERIOD, [row(employeeId, 100)]);
    const first = getDemoState()!.payslips.find(
      (p) => p.period_month === PERIOD
    )!;

    demoGeneratePayroll(PERIOD, [row(employeeId, 200)]);
    const rows = getDemoState()!.payslips.filter(
      (p) => p.period_month === PERIOD
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(first.id);
    expect(rows[0].net).toBe(200);
  });

  it('removes drafts that are no longer in the run', () => {
    enterDemo('manager');
    const [a, b] = getDemoState()!.employees;
    demoGeneratePayroll(PERIOD, [row(a.id, 1), row(b.id, 2)]);
    demoGeneratePayroll(PERIOD, [row(a.id, 1)]);

    const rows = getDemoState()!.payslips.filter(
      (p) => p.period_month === PERIOD
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].employee_id).toBe(a.id);
  });

  it('moves forward only: draft ? approved ? paid', () => {
    enterDemo('manager');
    const employeeId = getDemoState()!.employees[0].id;
    demoGeneratePayroll(PERIOD, [row(employeeId, 100)]);
    const id = getDemoState()!.payslips.find(
      (p) => p.period_month === PERIOD
    )!.id;

    expect(() => demoSetPayslipStatus(id, 'paid')).toThrow(
      'invalid_transition'
    );
    demoSetPayslipStatus(id, 'approved');
    expect(
      getDemoState()!.payslips.find((p) => p.id === id)!.status
    ).toBe('approved');

    demoSetPayslipStatus(id, 'paid');
    const paid = getDemoState()!.payslips.find((p) => p.id === id)!;
    expect(paid.status).toBe('paid');
    expect(paid.paid_at).toBeTruthy();

    expect(() => demoSetPayslipStatus(id, 'approved')).toThrow(
      'invalid_transition'
    );
  });

  it('approves drafts in bulk but not paid rows', () => {
    enterDemo('manager');
    const state = getDemoState()!;
    const paid = state.payslips.find((p) => p.status === 'paid')!;
    demoGeneratePayroll(PERIOD, [
      row(state.employees[0].id, 1),
      row(state.employees[1].id, 2),
    ]);

    demoApprovePayroll(PERIOD);
    const rows = getDemoState()!.payslips.filter(
      (p) => p.period_month === PERIOD
    );
    expect(rows.every((p) => p.status === 'approved')).toBe(true);
    // The unrelated paid row is untouched.
    expect(
      getDemoState()!.payslips.find((p) => p.id === paid.id)!.status
    ).toBe('paid');
  });

  it('pays approved rows in bulk and leaves drafts alone', () => {
    enterDemo('manager');
    const [a, b] = getDemoState()!.employees;
    demoGeneratePayroll(PERIOD, [row(a.id, 1), row(b.id, 2)]);
    const approved = getDemoState()!.payslips.find(
      (p) => p.employee_id === a.id && p.period_month === PERIOD
    )!;
    demoSetPayslipStatus(approved.id, 'approved');

    demoPayPayroll(PERIOD);

    const rows = getDemoState()!.payslips.filter(
      (p) => p.period_month === PERIOD
    );
    const byEmployee = new Map(rows.map((p) => [p.employee_id, p]));
    expect(byEmployee.get(a.id)!.status).toBe('paid');
    expect(byEmployee.get(a.id)!.paid_at).toBeTruthy();
    expect(byEmployee.get(b.id)!.status).toBe('draft');
  });
});

describe('Demo seed history (payroll review)', () => {
  it('seeds a month of attendance so payroll is not all absence', () => {
    enterDemo('manager');
    const state = getDemoState()!;
    const d = new Date(`${todayInZone()}T00:00:00Z`);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - 1);
    const lastMonth = d.toISOString().slice(0, 7);

    const logs = state.attendance.filter((l) =>
      l.work_date.startsWith(lastMonth)
    );
    expect(logs.length).toBeGreaterThan(20);
    expect(new Set(logs.map((l) => l.employee_id)).size).toBeGreaterThan(1);
    // A believable month: mostly present, a few late, a few absences
    // (which simply have no log row).
    expect(logs.some((l) => l.status === 'late')).toBe(true);
    expect(logs.every((l) => l.check_in_at !== null)).toBe(true);
  });
});

describe('Demo seed version', () => {
  it('writes the current seed version', () => {
    enterDemo('manager');
    expect(getDemoState()!.seed_version).toBe(DEMO_SEED_VERSION);
  });

  it('treats older demo data as stale so it can be rebuilt', () => {
    expect(isStaleDemoState({ seed_version: DEMO_SEED_VERSION - 1 })).toBe(true);
    expect(isStaleDemoState(null)).toBe(true);
    enterDemo('employee');
    expect(isStaleDemoState(getDemoState())).toBe(false);
  });
});


describe('branch editing and employee removal (local guards)', () => {
  it('updates a branch in place and keeps its QR secret', () => {
    enterDemo('manager');
    const branch = getDemoState()!.branches[0];
    demoUpdateBranch(branch.id, {
      name: 'Moved Branch',
      lat: 25.1,
      lng: 47.2,
      radius_m: 200,
    });
    const after = getDemoState()!.branches.find((b) => b.id === branch.id)!;
    expect(after.name).toBe('Moved Branch');
    expect(after.lat).toBe(25.1);
    expect(after.lng).toBe(47.2);
    expect(after.radius_m).toBe(200);
    expect(after.qr_secret).toBe(branch.qr_secret);
  });

  it('rejects updating a branch that does not exist', () => {
    enterDemo('manager');
    expect(() =>
      demoUpdateBranch('00000000-0000-4000-8000-000000000000', {
        name: 'Ghost',
        lat: 0,
        lng: 0,
        radius_m: 100,
      })
    ).toThrow('branch_missing');
  });

  it('terminates an employee without deleting their history', () => {
    enterDemo('manager');
    const target = getDemoState()!.employees.find(
      (e) => e.role === 'employee'
    )!;
    demoTerminateEmployee(target.id);
    const state = getDemoState()!;
    expect(state.employees.find((e) => e.id === target.id)?.status).toBe(
      'terminated'
    );
    // History rows survive a termination.
    expect(
      state.leaves.some((l) => l.employee_id === target.id) ||
        state.attendance.some((a) => a.employee_id === target.id) ||
        state.contracts.some((c) => c.employee_id === target.id)
    ).toBe(true);
  });

  it('refuses to terminate or delete yourself', () => {
    enterDemo('manager');
    const me = getDemoState()!.profile;
    expect(() => demoTerminateEmployee(me.id)).toThrow(
      'cannot_terminate_self'
    );
    expect(() => demoRemoveEmployee(me.id)).toThrow('cannot_delete_self');
  });

  it('a manager cannot terminate or delete the owner', () => {
    enterDemo('manager');
    updateDemo((s) => {
      s.profile = s.employees.find((e) => e.role === 'manager')!;
      return s;
    });
    const owner = getDemoState()!.employees.find((e) => e.role === 'owner')!;
    expect(() => demoTerminateEmployee(owner.id)).toThrow('owner_protected');
    expect(() => demoRemoveEmployee(owner.id)).toThrow('owner_protected');
  });

  it('hard deletion removes every referencing row and detaches decisions', () => {
    enterDemo('manager');
    const target = getDemoState()!.employees.find(
      (e) => e.role === 'manager'
    )!;
    demoRemoveEmployee(target.id);
    const state = getDemoState()!;
    expect(state.employees.some((e) => e.id === target.id)).toBe(false);
    expect(state.attendance.some((a) => a.employee_id === target.id)).toBe(false);
    expect(state.leaves.some((l) => l.employee_id === target.id)).toBe(false);
    expect(state.contracts.some((c) => c.employee_id === target.id)).toBe(false);
    expect(state.payslips.some((p) => p.employee_id === target.id)).toBe(false);
    expect(state.assignments.some((a) => a.employee_id === target.id)).toBe(false);
    expect(state.breaks.some((b) => b.employee_id === target.id)).toBe(false);
    expect(state.notifications.some((n) => n.employee_id === target.id)).toBe(false);
    // Decisions they made stay, detached; reports lose the manager link.
    expect(state.leaves.every((l) => l.decided_by !== target.id)).toBe(true);
    expect(state.employees.every((e) => e.manager_id !== target.id)).toBe(true);
  });
});


describe('company editing and salary fields (local)', () => {
  it('updates company name, Arabic name and CR number', () => {
    enterDemo('manager');
    const before = getDemoState()!.company;
    demoUpdateCompany({
      name: 'New Trading Co.',
      name_ar: 'شركة جديدة',
      cr_number: '1010998877',
    });
    const company = getDemoState()!.company;
    expect(company.name).toBe('New Trading Co.');
    expect(company.name_ar).toBe('شركة جديدة');
    expect(company.cr_number).toBe('1010998877');
    // Untouched fields survive the edit.
    expect(company.id).toBe(before.id);
    expect(company.timezone).toBe(before.timezone);
  });

  it('an employee-role profile cannot edit company details', () => {
    enterDemo('employee');
    expect(() =>
      demoUpdateCompany({ name: 'X', name_ar: null, cr_number: null })
    ).toThrow('forbidden');
  });

  it('stores salary and allowances on add, updates them on edit', () => {
    enterDemo('manager');
    demoAddEmployee({
      full_name: 'Paid Person',
      email: 'paid@example.attendai',
      department: 'Ops',
      position: 'Tech',
      role: 'employee',
      base_salary: 9000,
      housing_allowance: 1500,
      transport_allowance: 600,
      other_allowance: 250,
    });
    const added = getDemoState()!.employees.find(
      (e) => e.email === 'paid@example.attendai'
    )!;
    expect(added.base_salary).toBe(9000);
    expect(added.housing_allowance).toBe(1500);
    expect(added.transport_allowance).toBe(600);
    expect(added.other_allowance).toBe(250);

    demoUpdateEmployee(added.id, {
      base_salary: 9500,
      housing_allowance: 1800,
    });
    const updated = getDemoState()!.employees.find((e) => e.id === added.id)!;
    expect(updated.base_salary).toBe(9500);
    expect(updated.housing_allowance).toBe(1800);
    expect(updated.transport_allowance).toBe(600);
  });
});


describe('GPS accuracy threshold (local)', () => {
  it('merges gps_accuracy_threshold_m into company settings', () => {
    enterDemo('owner');
    const before = (getDemoState()!.company.settings ?? {}) as Record<
      string,
      unknown
    >;
    demoUpdateCompany({
      name: 'Threshold Co',
      name_ar: null,
      cr_number: null,
      gps_accuracy_threshold_m: 300,
    });
    const after = (getDemoState()!.company.settings ?? {}) as Record<
      string,
      unknown
    >;
    expect(after.gps_accuracy_threshold_m).toBe(300);
    expect(after).toMatchObject({
      ...before,
      gps_accuracy_threshold_m: 300,
    });
    expect(getDemoState()!.company.name).toBe('Threshold Co');
  });
});
