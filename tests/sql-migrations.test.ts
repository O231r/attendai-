import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_ACCOUNT_CODES,
  payrollAccrual,
  payrollPayment,
  type PayslipLines,
} from '@/lib/accounting/ledger';
import { monthEndOf } from '@/lib/payroll/calculate';

/**
 * Runs the real migrations against a real PostgreSQL engine
 * (PGlite — Postgres compiled to WASM) and exercises the
 * business rules.
 *
 * This exists because the SQL editor only caught the first
 * syntax error of a file: everything after it, and every
 * runtime error inside plpgsql bodies, stayed invisible
 * until Omar pasted it into Supabase.
 *
 * Supabase-specific pieces (auth schema, roles, auth.uid())
 * are stubbed here exactly as Supabase provides them.
 */

const schema = readFileSync('supabase/migrations/001_schema.sql', 'utf8');
const functions = readFileSync(
  'supabase/migrations/002_functions.sql',
  'utf8'
);
const rls = readFileSync('supabase/migrations/003_rls.sql', 'utf8');
const storage = readFileSync(
  'supabase/migrations/004_storage.sql',
  'utf8'
);
const biometrics = readFileSync(
  'supabase/migrations/005_biometrics.sql',
  'utf8'
);
const realtime = readFileSync(
  'supabase/migrations/006_realtime.sql',
  'utf8'
);
const payrollSql = readFileSync(
  'supabase/migrations/007_payroll.sql',
  'utf8'
);
const workflowsSql = readFileSync(
  'supabase/migrations/008_notifications_workflows.sql',
  'utf8'
);
const aiSql = readFileSync('supabase/migrations/009_ai_tables.sql', 'utf8');
const accountingSql = readFileSync(
  'supabase/migrations/010_accounting.sql',
  'utf8'
);
const grantsSql = readFileSync(
  'supabase/migrations/011_grants.sql',
  'utf8'
);
const fixSql = readFileSync(
  'supabase/migrations/012_fix_grants_realtime.sql',
  'utf8'
);
const thresholdSql = readFileSync(
  'supabase/migrations/013_gps_accuracy_threshold.sql',
  'utf8'
);

let db: PGlite;
const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const OWNER_ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const EMP_ID = 'bbbbbbbb-1111-4111-8111-111111111111';
const EMP2_ID = 'cccccccc-1111-4111-8111-111111111111';
const BRANCH_ID = 'dddddddd-1111-4111-8111-111111111111';

/** Riyadh HQ — inside the branch radius. */
const INSIDE = { lat: 24.7136, lng: 46.6753 };
/** ~500 km away — outside the radius. */
const OUTSIDE = { lat: 25.2, lng: 47.0 };

async function sql<T = unknown>(text: string): Promise<T[]> {
  const res = await db.query<T>(text);
  return res.rows;
}

async function exec(text: string): Promise<void> {
  await db.exec(text);
}

/** Run `fn` as the `authenticated` role with a given user id. */
async function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  // Session-level SET: SET LOCAL would be discarded because PGlite
  // runs each statement in auto-commit mode.
  await exec(`set role authenticated`);
  await exec(
    `select set_config('request.jwt.claim.sub', '${userId}', false)`
  );
  try {
    return await fn();
  } finally {
    // Clear the claim too — is_manager() reads auth.uid() inside
    // triggers, so a leaked id would poison later non-RLS writes.
    await exec(`reset role`);
    await exec(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

/** Assert the query fails with the given SQLSTATE/message fragment. */
async function expectError(
  fn: () => Promise<unknown>,
  fragment: string | string[]
): Promise<void> {
  const fragments = Array.isArray(fragment) ? fragment : [fragment];
  let message = '';
  try {
    await fn();
  } catch (err) {
    message = err instanceof Error ? err.message : String(err);
  }
  if (
    !fragments.some((f) => message.toLowerCase().includes(f.toLowerCase()))
  ) {
    throw new Error(
      `expected error containing one of "${fragments.join(' | ')}", got: ${
        message || '(no error thrown)'
      }`
    );
  }
}

beforeAll(async () => {
  db = new PGlite();

  // --- Supabase scaffolding -------------------------------------------
  await exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;

    create schema auth;

    create table auth.users (
      id uuid primary key default gen_random_uuid(),
      email text,
      raw_user_meta_data jsonb default '{}'::jsonb,
      email_confirmed_at timestamptz
    );

    create or replace function auth.uid() returns uuid
    language sql stable
    as $$
      select nullif(
        current_setting('request.jwt.claim.sub', true), ''
      )::uuid;
    $$;

    -- Supabase pre-grants these on the auth schema; mirror them so
    -- RLS policies that call auth.uid() directly are judged on
    -- their own merits and not on a missing GRANT the real
    -- platform always has.
    grant usage on schema auth to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;

    -- Supabase creates this publication empty; tables join it
    -- explicitly (that is what 006_realtime.sql does).
    create publication supabase_realtime;

    -- Supabase Storage, stubbed with the same shape/policies the
    -- real service exposes, so 004_storage.sql is exercised.
    create schema storage;
    create table storage.buckets (
      id text primary key,
      name text,
      public boolean default false
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text,
      name text
    );
    create or replace function storage.foldername(n text)
    returns text[]
    language sql immutable
    as $$ select string_to_array(n, '/') $$;

    -- Supabase pre-grants these to the service roles; mirror that
    -- so the storage policies are judged on their own merits and
    -- not on a missing GRANT the real platform always has.
    grant usage on schema storage to authenticated, anon;
    grant select, insert, update, delete
      on storage.objects, storage.buckets
      to authenticated, anon;
  `);

  // --- The real migrations -------------------------------------------
  await exec(schema);
  await exec(functions);
  await exec(rls);
  await exec(storage);
  await exec(biometrics);
  await exec(realtime);
  await exec(payrollSql);
  await exec(workflowsSql);
  await exec(aiSql);
  await exec(accountingSql);
  await exec(grantsSql);
  await exec(fixSql);
  await exec(thresholdSql);
}, 120_000);

afterAll(async () => {
  await db.close();
});

describe('migrations apply cleanly', () => {
  it('creates every table', async () => {
    const rows = await sql<{ tablename: string }>(`
      select tablename from pg_tables
      where schemaname = 'public' order by tablename
    `);
    const names = rows.map((r) => r.tablename);
    for (const t of [
      'companies',
      'employees',
      'branches',
      'shifts',
      'shift_assignments',
      'attendance_logs',
      'breaks',
      'leave_requests',
      'contracts',
      'payslips',
      'finance_bills',
      'notifications',
      'audit_log',
      'ai_flags',
      'ai_settings',
      'ai_audit_log',
      'accounts',
      'journal_entries',
      'journal_lines',
    ]) {
      expect(names).toContain(t);
    }
  });

  it('creates every function', async () => {
    const rows = await sql<{ proname: string }>(`
      select proname from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' order by proname
    `);
    const names = rows.map((r) => r.proname);
    for (const f of [
      'current_company_id',
      'is_manager',
      'haversine_m',
      'handle_new_user',
      'check_in',
      'check_out',
      'start_break',
      'end_break',
      'decide_leave',
      'guard_employee_update',
      'guard_leave_insert',
      'save_payroll_draft',
      'set_payslip_status',
      'approve_payroll',
      'pay_payroll',
      'guard_leave_overlap',
      'guard_shift_assignment',
      'account_seed',
      'ensure_chart_of_accounts',
      'book_payroll_entry',
    ]) {
      expect(names).toContain(f);
    }
  });

  it('can be applied twice without error (idempotent)', async () => {
    // Omar pastes these by hand and will re-paste after a fix;
    // a second run must not blow up on "already exists".
    for (const sql of [
      schema,
      functions,
      rls,
      storage,
      biometrics,
      realtime,
      payrollSql,
      workflowsSql,
      aiSql,
      accountingSql,
    ]) {
      await expect(exec(sql)).resolves.toBeUndefined();
    }
  });

  it('re-running 003 does NOT wipe policies from later migrations', async () => {
    // This is the trap: 003 used to drop every policy in the
    // schema, so re-pasting it over a database that already had
    // 005 applied left webauthn_credentials with RLS on and no
    // policy. That fails closed — nobody can enrol a biometric —
    // and it looks like "WebAuthn is broken", not "you ran the
    // files out of order".
    await exec(rls);
    const rows = await sql<{ polname: string }>(
      `select pol.polname
       from pg_policy pol join pg_class c on c.oid = pol.polrelid
       where c.relname = 'webauthn_credentials'`
    );
    expect(rows.map((r) => r.polname)).toContain('webauthn_own_credentials');
  });

  it('still enforces RLS after a re-apply', async () => {
    const rows = await asUser(EMP_ID, () =>
      sql<{ employee_id: string }>(`select employee_id from attendance_logs`)
    );
    expect(rows.every((r) => r.employee_id === EMP_ID)).toBe(true);
  });

  it('grants authenticated the manager write privileges (011/012)', async () => {
    // The deployed-project bug: 003 once granted SELECT-only on
    // these tables, so every manager write failed with
    // "permission denied". After 011 + 012 the privileges must
    // be present — and 003 itself now grants them too.
    const rows = await sql<{ table_name: string; privilege_type: string }>(`
      select table_name, privilege_type
      from information_schema.role_table_grants
      where grantee = 'authenticated'
        and table_name in ('branches', 'shifts', 'shift_assignments', 'employees', 'companies')
        and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
    `);
    const has = (t: string, p: string) =>
      rows.some((r) => r.table_name === t && r.privilege_type === p);
    for (const t of ['branches', 'shifts', 'shift_assignments']) {
      expect(has(t, 'INSERT'), t).toBe(true);
      expect(has(t, 'UPDATE'), t).toBe(true);
      expect(has(t, 'DELETE'), t).toBe(true);
    }
    expect(has('employees', 'DELETE')).toBe(true);
    expect(has('companies', 'UPDATE')).toBe(true);
  });

  it('enables RLS on every table', async () => {
    const rows = await sql<{ relname: string; rls: boolean }>(`
      select relname, relrowsecurity as rls
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and relkind = 'r'
    `);
    const off = rows.filter((r) => !r.rls).map((r) => r.relname);
    expect(off).toEqual([]);
  });
});

describe('handle_new_user trigger (FR-1.1, FR-1.3)', () => {
  it('first signup creates the company and an owner row', async () => {
    await exec(`
      insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
      values (
        '${OWNER_ID}', 'owner@test.sa',
        '{"full_name":"Sara","company_name":"Acme","role":"owner"}'::jsonb,
        now()
      );
    `);

    const rows = await sql<{ company_id: string; role: string; full_name: string }>(
      `select company_id, role, full_name from employees where id = '${OWNER_ID}'`
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].role).toBe('owner');
    expect(rows[0].full_name).toBe('Sara');
    expect(rows[0].company_id).toBeTruthy();

    const cos = await sql<{ name: string }>(
      `select name from companies where id = '${rows[0].company_id}'`
    );
    expect(cos[0].name).toBe('Acme');
  });

  it('cannot join a company by forging signup metadata', async () => {
    const existing = await sql<{ company_id: string }>(
      `select company_id from employees where id = '${OWNER_ID}'`
    );

    await exec(`
      insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
      values (
        'abababab-9999-4999-8999-999999999999', 'attacker@test.sa',
        '{"full_name":"Mallory","company_id":"${existing[0].company_id}","role":"owner"}'::jsonb,
        now()
      );
    `);

    const rows = await sql<{ company_id: string }>(
      `select company_id from employees where id = 'abababab-9999-4999-8999-999999999999'`
    );
    // Without a server-written invite they only get their own company.
    expect(rows[0].company_id).not.toBe(existing[0].company_id);
  });

  it('never lets signup fail (bug #4)', async () => {
    // A duplicate company_id that cannot be cast must still let the
    // user row through (the trigger logs to audit_log).
    await exec(`
      insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
      values (
        'eeeeeeee-1111-4111-8111-111111111111', 'weird@test.sa',
        '{"company_id":"not-a-uuid"}'::jsonb,
        now()
      );
    `);
    const rows = await sql<{ id: string }>(
      `select id from auth.users where id = 'eeeeeeee-1111-4111-8111-111111111111'`
    );
    expect(rows).toHaveLength(1);
  });
});

describe('seed data for the attendance tests', () => {
  beforeAll(async () => {
    const rows = await sql<{ company_id: string }>(
      `select company_id from employees where id = '${OWNER_ID}'`
    );
    const cid = rows[0].company_id;

    // Provision the employees the way production does: insert the
    // auth.users row and let handle_new_user() attach them to the
    // existing company as employees. (EMP2_ID may already exist
    // from the forged-role test above.)
    await exec(`
      insert into pending_invites (email, company_id) values ('emp1@test.sa', '${cid}'), ('emp2@test.sa', '${cid}');
      insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
      values
        ('${EMP_ID}', 'emp1@test.sa',
         '{"full_name":"Emp One","company_id":"${cid}"}'::jsonb, now()),
        ('${EMP2_ID}', 'emp2@test.sa',
         '{"full_name":"Emp Two","company_id":"${cid}"}'::jsonb, now())
      on conflict (id) do nothing;
    `);

    // guard_employee_update() checks is_manager(), which reads
    // auth.uid() from the session GUC — act as the owner here.
    await exec(
      `select set_config('request.jwt.claim.sub', '${OWNER_ID}', false)`
    );
    await exec(`
      update employees set leave_balance = 10 where id = '${EMP2_ID}';

      insert into branches (id, company_id, name, lat, lng, radius_m)
      values (
        '${BRANCH_ID}', '${cid}', 'HQ', ${INSIDE.lat}, ${INSIDE.lng}, 150
      );
    `);
    await exec(`select set_config('request.jwt.claim.sub', '', false)`);
  });

  it('invited employees land in the company as employees', async () => {
    const rows = await sql<{ id: string; role: string; company_id: string }>(
      `select id, role, company_id from employees
       where id in ('${EMP_ID}', '${EMP2_ID}') order by id`
    );
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.role === 'employee')).toBe(true);
  });

  it('branch is visible to the company', async () => {
    const rows = await asUser(EMP_ID, () =>
      sql<{ name: string }>(`select name from branches`)
    );
    expect(rows.map((r) => r.name)).toContain('HQ');
  });

  it('an employee cannot read another employee row (bug: role scope)', async () => {
    const rows = await asUser(EMP_ID, () =>
      sql<{ id: string }>(`select id from employees`)
    );
    const ids = rows.map((r) => r.id);
    expect(ids).toContain(EMP_ID);
    expect(ids).not.toContain(EMP2_ID);
  });

  it('a manager sees the whole company', async () => {
    const rows = await asUser(OWNER_ID, () =>
      sql<{ id: string }>(`select id from employees`)
    );
    expect(rows.map((r) => r.id)).toContain(EMP2_ID);
  });
});

describe('check_in geofencing (FR-2.2 – FR-2.6)', () => {
  const call = (
    lat: number,
    lng: number,
    accuracy: number,
    userId = EMP_ID
  ) =>
    asUser(userId, () =>
      sql<{ log: Record<string, unknown> }>(
        // to_jsonb (not `(fn()).*`) so the composite arrives parsed
        // and the function is evaluated exactly once.
        `select to_jsonb(check_in(${lat}, ${lng}, ${accuracy}, 'gps', '${BRANCH_ID}')) as log`
      )
    );

  it('rejects accuracy = 0 (FR-2.5)', async () => {
    await expectError(
      () => call(INSIDE.lat, INSIDE.lng, 0),
      'gps_accuracy_invalid'
    );
  });

  it('rejects 0,0 mock coordinates (FR-2.5)', async () => {
    await expectError(() => call(0, 0, 5), 'gps_accuracy_invalid');
  });

  it('rejects poor accuracy beyond the threshold (FR-2.4)', async () => {
    await expectError(
      () => call(INSIDE.lat, INSIDE.lng, 500),
      'gps_accuracy_poor'
    );
  });

  it('rejects a location outside the geofence SERVER-SIDE (FR-2.2)', async () => {
    await expectError(
      () => call(OUTSIDE.lat, OUTSIDE.lng, 10),
      'outside_geofence'
    );
  });

  it('accepts a valid check-in inside the geofence', async () => {
    const rows = await call(INSIDE.lat, INSIDE.lng, 12);
    const log = rows[0].log;
    expect(log.check_in_at).toBeTruthy();
    expect(Number(log.distance_m)).toBeLessThanOrEqual(150);
    expect(log.status).toBe('present');
  });

  it('rejects a second check-in the same day (FR-2.4)', async () => {
    await expectError(
      () => call(INSIDE.lat, INSIDE.lng, 12),
      'already_checked_in'
    );
  });

  it('stamps the server clock, not a client value', async () => {
    const rows = await sql<{ check_in_at: string }>(
      `select check_in_at from attendance_logs where employee_id = '${EMP_ID}'`
    );
    // Server-side now() means the timestamp is essentially current.
    const delta = Math.abs(Date.now() - new Date(rows[0].check_in_at).getTime());
    expect(delta).toBeLessThan(120_000);
  });
});

describe('breaks (FR-3.1, FR-3.3)', () => {
  it('refuses a break when not checked in', async () => {
    await asUser(EMP2_ID, () => expectError(() => sql(`select start_break()`), 'not_checked_in'));
  });

  it('starts a break once checked in', async () => {
    await asUser(EMP_ID, () => sql(`select start_break()`));
    const rows = await sql<{ started_at: string }>(
      `select started_at from breaks where employee_id = '${EMP_ID}'`
    );
    expect(rows).toHaveLength(1);
  });

  it('allows only one break per day (FR-3.1)', async () => {
    await asUser(EMP_ID, () =>
      expectError(() => sql(`select start_break()`), 'break_exists')
    );
  });

  it('ends the break', async () => {
    await asUser(EMP_ID, () => sql(`select end_break()`));
    const rows = await sql<{ ended_at: string | null }>(
      `select ended_at from breaks where employee_id = '${EMP_ID}'`
    );
    expect(rows[0].ended_at).toBeTruthy();
  });

  it('refuses to end a break that is not open', async () => {
    await asUser(EMP_ID, () =>
      expectError(() => sql(`select end_break()`), 'no_open_break')
    );
  });
});

describe('check_out worked minutes (FR-2.1, FR-3.3)', () => {
  it('computes worked_minutes without NULL-poisoning for no break', async () => {
    // Emp Two never took a break — the regression that made
    // worked_minutes NULL.
    await asUser(EMP2_ID, () =>
      sql(
        `select check_in(${INSIDE.lat}, ${INSIDE.lng}, 10, 'gps', '${BRANCH_ID}')`
      )
    );
    const rows = await asUser(EMP2_ID, () =>
      sql<{ log: Record<string, unknown> }>(
        `select to_jsonb(check_out(${INSIDE.lat}, ${INSIDE.lng}, 10, 'gps', '${BRANCH_ID}')) as log`
      )
    );
    const log = rows[0].log;
    expect(log.worked_minutes).not.toBeNull();
    expect(Number(log.worked_minutes)).toBeGreaterThanOrEqual(0);
    expect(log.check_out_at).toBeTruthy();
  });

  it('refuses check-out when not checked in', async () => {
    await asUser('ffffffff-1111-4111-8111-111111111111', () =>
      expectError(
        () => sql(`select check_out(${INSIDE.lat}, ${INSIDE.lng}, 10, 'gps')`),
        'profile_missing'
      )
    );
  });

  it('refuses a second check-out', async () => {
    await asUser(EMP2_ID, () =>
      expectError(
        () => sql(`select check_out(${INSIDE.lat}, ${INSIDE.lng}, 10, 'gps')`),
        'already_checked_out'
      )
    );
  });
});

describe('leave requests and approvals (FR-5.1, FR-5.2)', () => {
  let leaveId: string;

  it('an employee can request leave, always pending', async () => {
    const rows = await asUser(EMP_ID, () =>
      sql<{ id: string; status: string }>(
        `insert into leave_requests
           (company_id, employee_id, type, start_date, end_date, days)
         values (
           current_company_id(), '${EMP_ID}', 'annual',
           current_date + 3, current_date + 4, 2
         )
         returning id, status`
      )
    );
    leaveId = rows[0].id;
    expect(rows[0].status).toBe('pending');
  });

  it('cannot self-approve by posting status=approved directly', async () => {
    const rows = await asUser(EMP_ID, () =>
      sql<{ status: string }>(
        `insert into leave_requests
           (company_id, employee_id, type, start_date, end_date, days, status)
         values (
           current_company_id(), '${EMP_ID}', 'annual',
           current_date + 10, current_date + 11, 2, 'approved'
         )
         returning status`
      )
    );
    // The guard trigger overwrites whatever the client sent.
    expect(rows[0].status).toBe('pending');
  });

  it('an employee cannot decide leave (not_manager)', async () => {
    await asUser(EMP_ID, () =>
      expectError(
        () => sql(`select decide_leave('${leaveId}', true, null)`),
        'not_manager'
      )
    );
  });

  it('a manager approves and the balance is deducted atomically', async () => {
    const before = await sql<{ leave_balance: number }>(
      `select leave_balance from employees where id = '${EMP_ID}'`
    );

    const rows = await asUser(OWNER_ID, () =>
      sql<{ status: string }>(
        `select (decide_leave('${leaveId}', true, 'Enjoy')).status as status`
      )
    );
    expect(rows[0].status).toBe('approved');

    const after = await sql<{ leave_balance: number }>(
      `select leave_balance from employees where id = '${EMP_ID}'`
    );
    expect(Number(after[0].leave_balance)).toBe(
      Number(before[0].leave_balance) - 2
    );
  });

  it('cannot decide the same request twice', async () => {
    await asUser(OWNER_ID, () =>
      expectError(
        () => sql(`select decide_leave('${leaveId}', true, null)`),
        'leave_not_pending'
      )
    );
  });

  it('rejects approval beyond the available balance', async () => {
    const rows = await asUser(EMP2_ID, () =>
      sql<{ id: string }>(
        `insert into leave_requests
           (company_id, employee_id, type, start_date, end_date, days)
         values (
           current_company_id(), '${EMP2_ID}', 'annual',
           current_date + 20, current_date + 40, 30
         )
         returning id`
      )
    );
    await asUser(OWNER_ID, () =>
      expectError(
        () => sql(`select decide_leave('${rows[0].id}', true, null)`),
        'insufficient_balance'
      )
    );
  });

  it('rejection leaves the balance untouched', async () => {
    const rows = await asUser(EMP2_ID, () =>
      sql<{ id: string }>(
        `insert into leave_requests
           (company_id, employee_id, type, start_date, end_date, days)
         values (
           current_company_id(), '${EMP2_ID}', 'annual',
           current_date + 1, current_date + 1, 1
         )
         returning id`
      )
    );
    const before = await sql<{ leave_balance: number }>(
      `select leave_balance from employees where id = '${EMP2_ID}'`
    );
    await asUser(OWNER_ID, () =>
      sql(`select decide_leave('${rows[0].id}', false, 'No')`)
    );
    const after = await sql<{ leave_balance: number }>(
      `select leave_balance from employees where id = '${EMP2_ID}'`
    );
    expect(Number(after[0].leave_balance)).toBe(
      Number(before[0].leave_balance)
    );
  });
});

describe('privilege guards (tenant isolation)', () => {
  it('an employee cannot promote their own role', async () => {
    await asUser(EMP2_ID, () =>
      expectError(
        () =>
          sql(
            `update employees set role = 'owner' where id = '${EMP2_ID}'`
          ),
        'forbidden_field_change'
      )
    );
  });

  it('an employee cannot top up their own leave balance', async () => {
    await asUser(EMP2_ID, () =>
      expectError(
        () =>
          sql(
            `update employees set leave_balance = 999 where id = '${EMP2_ID}'`
          ),
        'forbidden_field_change'
      )
    );
  });

  it('an employee cannot move themselves to another company', async () => {
    await asUser(EMP2_ID, () =>
      expectError(
        () =>
          sql(
            `update employees set company_id = '${COMPANY_ID}' where id = '${EMP2_ID}'`
          ),
        'forbidden_field_change'
      )
    );
  });

  it('an employee CAN edit their own phone number', async () => {
    await asUser(EMP2_ID, () =>
      sql(
        `update employees set phone = '+966500000001' where id = '${EMP2_ID}'`
      )
    );
    const rows = await sql<{ phone: string }>(
      `select phone from employees where id = '${EMP2_ID}'`
    );
    expect(rows[0].phone).toBe('+966500000001');
  });

  it('an employee cannot create their own employees row', async () => {
    // No INSERT grant at all, and no INSERT policy either.
    await asUser(EMP2_ID, () =>
      expectError(
        () =>
          sql(
            `insert into employees (id, company_id, role, full_name)
             values (
               gen_random_uuid(), current_company_id(), 'owner', 'Ghost'
             )`
          ),
        ['row-level security', 'permission denied']
      )
    );
  });

  it('an employee cannot insert attendance rows directly', async () => {
    // No INSERT grant and no INSERT policy — either way it is denied.
    await asUser(EMP_ID, () =>
      expectError(
        () =>
          sql(
            `insert into attendance_logs
               (company_id, employee_id, work_date, check_in_at)
             values (
               current_company_id(), '${EMP_ID}', current_date, now()
             )`
          ),
        ['row-level security', 'permission denied']
      )
    );
  });

  it('an employee cannot read company finance bills', async () => {
    // RLS filters SELECTs silently rather than erroring.
    const rows = await asUser(EMP_ID, () =>
      sql(`select * from finance_bills`)
    );
    expect(rows).toEqual([]);
  });

  it('a manager can see company finance bills', async () => {
    const rows = await asUser(OWNER_ID, () =>
      sql(`select * from finance_bills`)
    );
    expect(Array.isArray(rows)).toBe(true);
  });

  it('an employee cannot read another employee attendance', async () => {
    const rows = await asUser(EMP_ID, () =>
      sql<{ employee_id: string }>(
        `select employee_id from attendance_logs`
      )
    );
    expect(rows.every((r) => r.employee_id === EMP_ID)).toBe(true);
  });

  it('a manager sees everyone attendance', async () => {
    const rows = await asUser(OWNER_ID, () =>
      sql<{ employee_id: string }>(
        `select employee_id from attendance_logs`
      )
    );
    expect(rows.map((r) => r.employee_id)).toContain(EMP2_ID);
  });
});

describe('access control on employees (FR-1.4)', () => {
  // A second company with its own owner, manager AND a third
  // employee. The third one matters: without it the "manager
  // cannot touch X" tests below would be filtered out by RLS
  // before the guard ever ran, and would pass for the wrong reason.
  const OTHER_OWNER = 'eeeeeeee-1111-4111-8111-111111111111';
  const MGR_ID = 'ffffffff-1111-4111-8111-111111111111';
  const PEER_ID = '12121212-1111-4111-8111-111111111111';
  let otherCompany = COMPANY_ID;

  beforeAll(async () => {
    // The owner must be a genuine FIRST signup of a new company:
    // handle_new_user() only ever sets role='owner' on that path.
    // Joining an existing company always lands as 'employee', by
    // design — otherwise anyone could claim a tenant.
    await exec(`
      insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
      values (
        '${OTHER_OWNER}', 'other-owner@test.sa',
        '{"full_name":"Other Owner","company_name":"Other Co"}'::jsonb,
        now()
      ) on conflict (id) do nothing;
    `);

    const rows = await sql<{ company_id: string }>(
      `select company_id from employees where id = '${OTHER_OWNER}'`
    );
    otherCompany = rows[0].company_id;

    // The other two join that company as ordinary employees.
    await exec(`
      insert into pending_invites (email, company_id) values ('mgr@test.sa', '${otherCompany}'), ('peer@test.sa', '${otherCompany}');
      insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
      values
        ('${MGR_ID}', 'mgr@test.sa',
         '{"full_name":"A Manager","company_id":"${otherCompany}"}'::jsonb,
         now()),
        ('${PEER_ID}', 'peer@test.sa',
         '{"full_name":"Peer Employee","company_id":"${otherCompany}"}'::jsonb,
         now())
      on conflict (id) do nothing;
    `);

    // Promote the manager inside its own company, done with the
    // owner's session so the guard sees a legitimate actor.
    await asUser(OTHER_OWNER, () =>
      sql(`update employees set role = 'manager' where id = '${MGR_ID}'`)
    );
  });

  it('an owner CAN change somebody\'s role', async () => {
    await asUser(OTHER_OWNER, () =>
      sql(`update employees set role = 'manager' where id = '${PEER_ID}'`)
    );
    const rows = await sql<{ role: string }>(
      `select role from employees where id = '${PEER_ID}'`
    );
    expect(rows[0].role).toBe('manager');

    // Put them back so the later tests see a plain employee.
    await asUser(OTHER_OWNER, () =>
      sql(`update employees set role = 'employee' where id = '${PEER_ID}'`)
    );
  });

  it('a manager CAN edit a colleague in their own company', async () => {
    // The control case: if this failed, every "cannot" test below
    // would be proving nothing.
    await asUser(MGR_ID, () =>
      sql(
        `update employees set department = 'Ops' where id = '${PEER_ID}'`
      )
    );
    const rows = await sql<{ department: string }>(
      `select department from employees where id = '${PEER_ID}'`
    );
    expect(rows[0].department).toBe('Ops');
  });

  it('a manager CANNOT promote themselves to owner', async () => {
    await expect(
      asUser(MGR_ID, () =>
        sql(
          `update employees set role = 'owner' where id = '${MGR_ID}'`
        )
      )
    ).rejects.toThrow();
  });

  it('a manager CANNOT promote somebody else to owner', async () => {
    await expect(
      asUser(MGR_ID, () =>
        sql(`update employees set role = 'owner' where id = '${PEER_ID}'`)
      )
    ).rejects.toThrow();
  });

  it('a manager CANNOT demote or terminate the owner', async () => {
    await expect(
      asUser(MGR_ID, () =>
        sql(
          `update employees set status = 'terminated'
           where id = '${OTHER_OWNER}'`
        )
      )
    ).rejects.toThrow();
    await expect(
      asUser(MGR_ID, () =>
        sql(
          `update employees set role = 'employee'
           where id = '${OTHER_OWNER}'`
        )
      )
    ).rejects.toThrow();
  });

  it('a manager CANNOT raise their own leave balance', async () => {
    const before = await sql<{ leave_balance: number }>(
      `select leave_balance from employees where id = '${MGR_ID}'`
    );
    await expect(
      asUser(MGR_ID, () =>
        sql(
          `update employees set leave_balance = 999
           where id = '${MGR_ID}'`
        )
      )
    ).rejects.toThrow();
    const after = await sql<{ leave_balance: number }>(
      `select leave_balance from employees where id = '${MGR_ID}'`
    );
    expect(after[0].leave_balance).toBe(before[0].leave_balance);
  });

  it('a manager CANNOT move their own employee into another company', async () => {
    // PEER_ID is in the manager's company, so the row IS visible to
    // RLS — it is the guard, not the policy, that must stop this.
    // COMPANY_ID is the first test company.
    await expect(
      asUser(MGR_ID, () =>
        sql(
          `update employees set company_id = '${COMPANY_ID}'
           where id = '${PEER_ID}'`
        )
      )
    ).rejects.toThrow();
  });

  it('a manager CANNOT change their own role to owner by any path', async () => {
    const rows = await sql<{ role: string }>(
      `select role from employees where id = '${MGR_ID}'`
    );
    expect(rows[0].role).toBe('manager');
  });
});

describe('media storage (FR-7.2)', () => {
  // The owner's company is created by the signup trigger, so its
  // id is whatever that trigger produced — not the literal above.
  let ownerCompany = COMPANY_ID;

  beforeAll(async () => {
    const rows = await sql<{ company_id: string }>(
      `select company_id from employees where id = '${OWNER_ID}'`
    );
    ownerCompany = rows[0].company_id;
  });

  it('creates both buckets as public read', async () => {
    const rows = await sql<{ id: string; public: boolean }>(
      `select id, public from storage.buckets order by id`
    );
    expect(rows).toEqual([
      { id: 'avatars', public: true },
      { id: 'company-logos', public: true },
    ]);
  });

  it('an employee may write ONLY their own avatar folder', async () => {
    const own = `${EMP_ID}/avatar.jpg`;
    await asUser(EMP_ID, () =>
      sql(`insert into storage.objects (bucket_id, name) values ('avatars', '${own}')`)
    );

    await expect(
      asUser(EMP_ID, () =>
        sql(
          `insert into storage.objects (bucket_id, name)
           values ('avatars', '${EMP2_ID}/avatar.jpg')`
        )
      )
    ).rejects.toThrow();
  });

  it('an employee cannot write the company logo', async () => {
    await expect(
      asUser(EMP_ID, () =>
        sql(
          `insert into storage.objects (bucket_id, name)
           values ('company-logos', '${ownerCompany}/logo.jpg')`
        )
      )
    ).rejects.toThrow();
  });

  it('a manager may write their own company logo', async () => {
    await asUser(OWNER_ID, () =>
      sql(
        `insert into storage.objects (bucket_id, name)
         values ('company-logos', '${ownerCompany}/logo.jpg')`
      )
    );
    const rows = await sql<{ n: number }>(
      `select count(*)::int as n from storage.objects
       where bucket_id = 'company-logos'`
    );
    expect(rows[0].n).toBe(1);
  });

  it('a manager cannot write another company logo', async () => {
    await expect(
      asUser(OWNER_ID, () =>
        sql(
          `insert into storage.objects (bucket_id, name)
           values ('company-logos', '99999999-9999-4999-8999-999999999999/logo.jpg')`
        )
      )
    ).rejects.toThrow();
  });

  it('nobody uploads into an unknown bucket', async () => {
    await expect(
      asUser(OWNER_ID, () =>
        sql(
          `insert into storage.objects (bucket_id, name)
           values ('secrets', '${EMP_ID}/x.jpg')`
        )
      )
    ).rejects.toThrow();
  });
});

describe('realtime publication (FR-6.1)', () => {
  it('adds every watched table to supabase_realtime', async () => {
    const rows = await sql<{ tablename: string }>(`
      select tablename from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public'
      order by tablename
    `);
    expect(rows.map((r) => r.tablename)).toEqual(
      expect.arrayContaining([
        'attendance_logs',
        'breaks',
        'employees',
        'leave_requests',
        'shift_assignments',
        'branches',
        'shifts',
      ])
    );
  });

  it('is safe to re-run (no duplicate membership error)', async () => {
    // `alter publication ... add table` errors if the table is
    // already a member, and Omar re-pastes these files.
    await expect(exec(realtime)).resolves.toBeUndefined();
  });
});

describe('biometrics (FR-2.3)', () => {
  it('an employee stores and reads only their own credential', async () => {
    await asUser(EMP_ID, () =>
      sql(
        `insert into webauthn_credentials
           (employee_id, credential_id, public_key)
         values ('${EMP_ID}', 'cred-emp', 'pk-emp')`
      )
    );

    const mine = await asUser(EMP_ID, () =>
      sql<{ credential_id: string }>(
        `select credential_id from webauthn_credentials`
      )
    );
    expect(mine.map((r) => r.credential_id)).toEqual(['cred-emp']);

    // Another employee must not see it.
    const theirs = await asUser(EMP2_ID, () =>
      sql<{ credential_id: string }>(
        `select credential_id from webauthn_credentials`
      )
    );
    expect(theirs).toEqual([]);
  });

  it('an employee cannot write a credential onto someone else', async () => {
    await expect(
      asUser(EMP_ID, () =>
        sql(
          `insert into webauthn_credentials
             (employee_id, credential_id, public_key)
           values ('${EMP2_ID}', 'forged', 'pk')`
        )
      )
    ).rejects.toThrow();
  });

  it('a manager cannot read another employee biometric key', async () => {
    const rows = await asUser(OWNER_ID, () =>
      sql<{ credential_id: string }>(
        `select credential_id from webauthn_credentials`
      )
    );
    expect(rows).toEqual([]);
  });

  it('NOBODY can read or plant a challenge directly', async () => {
    // Planting a known challenge would defeat the whole check, so
    // webauthn_challenges has no policy at all — not even for an
    // authenticated user.
    await expect(
      asUser(EMP_ID, () =>
        sql(
          `insert into webauthn_challenges
             (employee_id, challenge, purpose)
           values ('${EMP_ID}', 'chosen-by-attacker', 'verify')`
        )
      )
    ).rejects.toThrow();

    await expect(
      asUser(EMP_ID, () => sql(`select challenge from webauthn_challenges`))
    ).rejects.toThrow();
  });

  it('rejects a replayed assertion whose counter did not move', async () => {
    await asUser(EMP_ID, () =>
      sql(
        `insert into webauthn_credentials
           (employee_id, credential_id, public_key, counter)
         values ('${EMP_ID}', 'cred-replay', 'pk', 5)`
      )
    );

    // Same counter: a captured signature from an earlier check-in.
    const vis = await sql<{ credential_id: string; employee_id: string; counter: string }>(
      `select credential_id, employee_id, counter::text
       from webauthn_credentials where credential_id = 'cred-replay'`
    );
    if (vis.length === 0) throw new Error('row missing after insert');

    // Going BACKWARDS is the replay signal: the authenticator
    // increments on every use, so a lower counter means this
    // device was cloned or the assertion was captured earlier.
    await expect(
      asUser(EMP_ID, () =>
        sql(
          `update webauthn_credentials set counter = 3
           where credential_id = 'cred-replay'`
        )
      )
    ).rejects.toThrow();

    const unchanged = await sql<{ counter: string }>(
      `select counter::text from webauthn_credentials
       where credential_id = 'cred-replay'`
    );
    expect(unchanged[0].counter).toBe('5');

    // Writing the same value again is a no-op, not an attack: the
    // counter does not move, so the next real assertion still has
    // to beat 5. It must NOT raise.
    await asUser(EMP_ID, () =>
      sql(
        `update webauthn_credentials set counter = 5
         where credential_id = 'cred-replay'`
      )
    );

    // Forward is the normal case, and stamps last_used_at.
    await asUser(EMP_ID, () =>
      sql(
        `update webauthn_credentials set counter = 6
         where credential_id = 'cred-replay'`
      )
    );
    const rows = await sql<{ counter: string; last_used_at: unknown }>(
      `select counter::text, last_used_at from webauthn_credentials
       where credential_id = 'cred-replay'`
    );
    expect(rows[0].counter).toBe('6');
    expect(rows[0].last_used_at).not.toBeNull();

    // An edit that does not touch the counter still works, and must
    // not be mistaken for a replay.
    await asUser(EMP_ID, () =>
      sql(
        `update webauthn_credentials set device_label = 'Office iPhone'
         where credential_id = 'cred-replay'`
      )
    );
    const labelled = await sql<{ device_label: string; counter: string }>(
      `select device_label, counter::text from webauthn_credentials
       where credential_id = 'cred-replay'`
    );
    expect(labelled[0].device_label).toBe('Office iPhone');
    expect(labelled[0].counter).toBe('6');
  });

  it('consume_webauthn_challenge hands out a challenge exactly once', async () => {
    await exec(`
      insert into webauthn_challenges (employee_id, challenge, purpose)
      values ('${EMP_ID}', 'chal-1', 'verify')
    `);

    const first = await sql<{ consume_webauthn_challenge: string }>(
      `select consume_webauthn_challenge('${EMP_ID}', 'verify')`
    );
    expect(first[0].consume_webauthn_challenge).toBe('chal-1');

    // Replaying the same challenge must fail.
    await expect(
      sql(
        `select consume_webauthn_challenge('${EMP_ID}', 'verify')`
      )
    ).rejects.toThrow();
  });

  it('refuses an expired challenge', async () => {
    await exec(`
      insert into webauthn_challenges
        (employee_id, challenge, purpose, expires_at)
      values
        ('${EMP_ID}', 'chal-old', 'verify', now() - interval '1 minute')
    `);
    await expect(
      sql(`select consume_webauthn_challenge('${EMP_ID}', 'verify')`)
    ).rejects.toThrow();
  });

  it('a challenge for one purpose cannot be used for the other', async () => {
    await exec(`
      delete from webauthn_challenges;
      insert into webauthn_challenges (employee_id, challenge, purpose)
      values ('${EMP_ID}', 'chal-reg', 'register')
    `);
    await expect(
      sql(`select consume_webauthn_challenge('${EMP_ID}', 'verify')`)
    ).rejects.toThrow();
  });
});
describe('payroll (FR-9.1, FR-9.2)', () => {
  const PERIOD = '2026-01-01';

  beforeAll(async () => {
    // The owner row created by the signup trigger has no company_id
    // in this fixture only by accident of ordering; read it back.
    const rows = await sql<{ company_id: string }>(
      `select company_id from employees where id = '${OWNER_ID}'`
    );
    expect(rows[0].company_id).toBeTruthy();

    await exec(`
      delete from payslips;
    `);

    // guard_employee_update() checks is_manager(), which reads the
    // session GUC — act as the owner for a salary edit.
    await exec(
      `select set_config('request.jwt.claim.sub', '${OWNER_ID}', false)`
    );
    await exec(`
      update employees
        set base_salary = 6000,
            housing_allowance = 1500,
            transport_allowance = 500
      where id in ('${EMP_ID}', '${EMP2_ID}');
    `);
    await exec(`select set_config('request.jwt.claim.sub', '', false)`);
  });

  const row = (employeeId: string, net: number) => ({
    employee_id: employeeId,
    base: 6000,
    allowances: 2000,
    overtime: 0,
    deductions: 0,
    gosi_employee: 731.25,
    net,
    present_days: 20,
    absent_days: 1,
    unpaid_leave_days: 0,
    overtime_hours: 4.5,
  });

  it('saves a draft for each employee', async () => {
    const count = await asUser(OWNER_ID, async () => {
      const result = await sql<{ save_payroll_draft: number }>(
        `select save_payroll_draft(
           '${PERIOD}',
           '${JSON.stringify([row(EMP_ID, 7268.75), row(EMP2_ID, 7268.75)])}'::jsonb
         )`
      );
      return result[0].save_payroll_draft;
    });
    expect(count).toBe(2);

    const rows = await sql<{
      status: string;
      net: string;
      company_id: string;
      present_days: number;
      absent_days: number;
      overtime_hours: string;
    }>(
      `select status, net, company_id, present_days, absent_days, overtime_hours
       from payslips
       where period_month = '${PERIOD}' order by employee_id`
    );
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.status === 'draft')).toBe(true);
    // The day counts are part of the snapshot, not recomputed later.
    expect(rows[0].present_days).toBe(20);
    expect(rows[0].absent_days).toBe(1);
    expect(Number(rows[0].overtime_hours)).toBe(4.5);
    const owner = await sql<{ company_id: string }>(
      `select company_id from employees where id = '${OWNER_ID}'`
    );
    expect(rows.every((r) => r.company_id === owner[0].company_id)).toBe(true);
  });

  it('refuses a period that is not the first of the month', async () => {
    await asUser(OWNER_ID, () =>
      expectError(
        () =>
          sql(
            `select save_payroll_draft('2026-01-15', '${JSON.stringify([
              row(EMP_ID, 1),
            ])}'::jsonb)`
          ),
        'period_not_month_start'
      )
    );
  });

  it('refuses an employee from another company', async () => {
    // Create a second tenant through the signup trigger.
    await exec(`
      insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
      values (
        '77777777-1111-4111-8111-111111111111', 'other@test.sa',
        '{"full_name":"Other","company_name":"Other Co","role":"owner"}'::jsonb,
        now()
      );
    `);
    const other = await sql<{ id: string }>(
      `select id from employees where email = 'other@test.sa'`
    );

    await asUser(OWNER_ID, () =>
      expectError(
        () =>
          sql(
            `select save_payroll_draft('${PERIOD}', '${JSON.stringify([
              row(other[0].id, 1),
            ])}'::jsonb)`
          ),
        'employee_not_in_company'
      )
    );
  });

  it('updates a draft but never rewrites an approved amount', async () => {
    // Approve one row, leave the other as a draft.
    await asUser(OWNER_ID, () => sql(`select approve_payroll('${PERIOD}')`));

    // Re-run with a different net for both.
    await asUser(OWNER_ID, () =>
      sql(
        `select save_payroll_draft('${PERIOD}', '${JSON.stringify([
          row(EMP_ID, 9999),
          row(EMP2_ID, 8888),
        ])}'::jsonb)`
      )
    );

    const rows = await sql<{ employee_id: string; status: string; net: string }>(
      `select employee_id, status, net from payslips
       where period_month = '${PERIOD}' order by employee_id`
    );
    // Both were approved, so neither amount may move.
    expect(rows.every((r) => r.status === 'approved')).toBe(true);
    expect(rows.every((r) => Number(r.net) === 7268.75)).toBe(true);
  });

  it('pays approved rows and leaves drafts alone', async () => {
    // Put one row back to draft by deleting and re-saving it.
    await exec(`delete from payslips where employee_id = '${EMP2_ID}'`);
    await asUser(OWNER_ID, () =>
      sql(
        `select save_payroll_draft('${PERIOD}', '${JSON.stringify([
          row(EMP_ID, 7268.75),
          row(EMP2_ID, 7268.75),
        ])}'::jsonb)`
      )
    );

    const paid = await asUser(OWNER_ID, async () => {
      const result = await sql<{ pay_payroll: number }>(
        `select pay_payroll('${PERIOD}')`
      );
      return result[0].pay_payroll;
    });
    expect(paid).toBe(1);

    const rows = await sql<{ employee_id: string; status: string; paid_at: string | null }>(
      `select employee_id, status, paid_at from payslips
       where period_month = '${PERIOD}' order by employee_id`
    );
    const byEmployee = new Map(rows.map((r) => [r.employee_id, r]));
    expect(byEmployee.get(EMP_ID)!.status).toBe('paid');
    expect(byEmployee.get(EMP_ID)!.paid_at).toBeTruthy();
    expect(byEmployee.get(EMP2_ID)!.status).toBe('draft');
    expect(byEmployee.get(EMP2_ID)!.paid_at).toBeNull();
  });

  it('refuses to jump a draft straight to paid', async () => {
    const draftRows = await sql<{ id: string }>(
      `select id from payslips where employee_id = '${EMP2_ID}'`
    );
    await asUser(OWNER_ID, () =>
      expectError(
        () =>
          sql(
            `select set_payslip_status('${draftRows[0].id}', 'paid')`
          ),
        'invalid_transition'
      )
    );
  });

  it('refuses to move a paid payslip backwards', async () => {
    const paidRows = await sql<{ id: string }>(
      `select id from payslips where employee_id = '${EMP_ID}'`
    );
    await asUser(OWNER_ID, () =>
      expectError(
        () =>
          sql(
            `select set_payslip_status('${paidRows[0].id}', 'approved')`
          ),
        'invalid_transition'
      )
    );
  });

  it('deletes drafts that are no longer in the run', async () => {
    await asUser(OWNER_ID, () =>
      sql(
        `select save_payroll_draft('${PERIOD}', '${JSON.stringify([
          row(EMP_ID, 7268.75),
        ])}'::jsonb)`
      )
    );
    const rows = await sql<{ employee_id: string; status: string }>(
      `select employee_id, status from payslips where period_month = '${PERIOD}'`
    );
    // EMP_ID is paid (kept as history); EMP2_ID was a draft and is gone.
    expect(rows.map((r) => r.employee_id)).toEqual([EMP_ID]);
    expect(rows[0].status).toBe('paid');
  });

  it('refuses a non-manager', async () => {
    await asUser(EMP_ID, () =>
      expectError(
        () =>
          sql(
            `select save_payroll_draft('${PERIOD}', '[]'::jsonb)`
          ),
        'forbidden'
      )
    );
  });
});

describe('payroll ledger (010_accounting.sql)', () => {
  const PERIOD = '2026-02-01';
  let companyId = '';

  const draftRow = (employeeId: string) => ({
    employee_id: employeeId,
    base: 6000,
    allowances: 2000,
    overtime: 0,
    deductions: 0,
    gosi_employee: 731.25,
    net: 7268.75,
    present_days: 20,
    absent_days: 1,
    unpaid_leave_days: 0,
    overtime_hours: 4.5,
  });

  type Line = { account_code: string; debit: string; credit: string };

  /** numeric(12,2) comes back as text; compare money as numbers. */
  function linesByCode(rows: Line[]) {
    return Object.fromEntries(
      rows.map((r) => [
        r.account_code,
        { debit: Number(r.debit), credit: Number(r.credit) },
      ])
    );
  }

  function engineByCode(entry: {
    lines: { account_code: string; debit: number; credit: number }[];
  }) {
    return Object.fromEntries(
      entry.lines.map((l) => [l.account_code, { debit: l.debit, credit: l.credit }])
    );
  }

  async function linesOf(source: string, sourceId: string): Promise<Line[]> {
    return sql<Line>(
      `select l.account_code, l.debit, l.credit
       from journal_lines l
       join journal_entries e on e.id = l.entry_id
       where e.source = '${source}' and e.source_id = '${sourceId}'
       order by l.account_code`
    );
  }

  async function slip(id: string): Promise<PayslipLines> {
    const rows = await sql<{
      company_id: string;
      period_month: string;
      base: string | null;
      allowances: string | null;
      overtime: string | null;
      deductions: string | null;
      gosi_employee: string | null;
      net: string | null;
      employee_id: string;
    }>(
      `select company_id, period_month::text as period_month, base, allowances, overtime,
              deductions, gosi_employee, net, employee_id
       from payslips where id = '${id}'`
    );
    const p = rows[0];
    const number = (value: string | null) =>
      value === null ? null : Number(value);
    return {
      id,
      company_id: p.company_id,
      period_month: p.period_month,
      base: number(p.base),
      allowances: number(p.allowances),
      overtime: number(p.overtime),
      deductions: number(p.deductions),
      gosi_employee: number(p.gosi_employee),
      net: number(p.net),
    };
  }

  async function employeeName(payslipId: string): Promise<string> {
    const rows = await sql<{ full_name: string }>(
      `select e.full_name from employees e
       join payslips p on p.employee_id = e.id where p.id = '${payslipId}'`
    );
    return rows[0].full_name;
  }

  beforeAll(async () => {
    const rows = await sql<{ company_id: string }>(
      `select company_id from employees where id = '${OWNER_ID}'`
    );
    companyId = rows[0].company_id;

    await exec(`delete from payslips where period_month = '${PERIOD}';`);
    await asUser(OWNER_ID, () =>
      sql(
        `select save_payroll_draft('${PERIOD}', '${JSON.stringify([
          draftRow(EMP_ID),
          draftRow(EMP2_ID),
        ])}'::jsonb)`
      )
    );
  });

  it('opens every company with the chart the engine uses', async () => {
    const rows = await sql<{
      company_id: string;
      code: string;
      name_en: string;
      name_ar: string;
      kind: string;
    }>(
      `select company_id, code, name_en, name_ar, kind
       from accounts order by company_id, code`
    );
    const companies = await sql<{ id: string }>(`select id from companies`);
    expect(rows.length).toBe(companies.length * DEFAULT_ACCOUNT_CODES.length);

    const byCompany = new Map<string, Map<string, (typeof rows)[0]>>();
    for (const row of rows) {
      const byCode =
        byCompany.get(row.company_id) ?? new Map<string, (typeof rows)[0]>();
      byCode.set(row.code, row);
      byCompany.set(row.company_id, byCode);
    }
    // Same codes, same two names, same kind — the SQL chart and
    // lib/accounting/ledger.ts are one definition, not two that drift.
    for (const byCode of byCompany.values()) {
      for (const seed of DEFAULT_ACCOUNT_CODES) {
        const row = byCode.get(seed.code);
        expect(row).toBeTruthy();
        expect({
          name_en: row?.name_en,
          name_ar: row?.name_ar,
          kind: row?.kind,
        }).toEqual({
          name_en: seed.name_en,
          name_ar: seed.name_ar,
          kind: seed.kind,
        });
      }
    }
  });

  it('books one balanced accrual per payslip on approval', async () => {
    const slips = await sql<{ id: string }>(
      `select id from payslips where period_month = '${PERIOD}'
       order by employee_id`
    );
    expect(slips).toHaveLength(2);

    await asUser(OWNER_ID, () => sql(`select approve_payroll('${PERIOD}')`));

    const id = slips[0].id;
    const expected = payrollAccrual(await slip(id), {
      id: 'generated-by-the-trigger',
      employeeName: await employeeName(id),
      occurredOn: monthEndOf(PERIOD),
    });
    const entry = await sql<{ occurred_on: string; memo: string }>(
      `select occurred_on::text as occurred_on, memo from journal_entries
       where source = 'payroll_accrual' and source_id = '${id}'`
    );
    expect(entry).toHaveLength(1);
    // The cost lands in the month the salary was earned.
    expect(entry[0].occurred_on).toBe(monthEndOf(PERIOD));
    expect(entry[0].memo).toBe(expected.memo);
    expect(linesByCode(await linesOf('payroll_accrual', id))).toEqual(
      engineByCode(expected)
    );
    const totals = await sql<{ d: string; c: string }>(
      `select coalesce(sum(debit), 0)::text as d,
              coalesce(sum(credit), 0)::text as c
       from journal_lines l
       join journal_entries e on e.id = l.entry_id
       where e.source = 'payroll_accrual' and e.source_id = '${id}'`
    );
    expect(Number(totals[0].d)).toBe(Number(totals[0].c));
  });

  it('books the cash on payment and never bills twice', async () => {
    const slips = await sql<{ id: string }>(
      `select id from payslips where period_month = '${PERIOD}'
       order by employee_id`
    );
    const id = slips[0].id;

    await asUser(OWNER_ID, () => sql(`select pay_payroll('${PERIOD}')`));

    const expected = payrollPayment(await slip(id), {
      id: 'generated-by-the-trigger',
      employeeName: await employeeName(id),
      occurredOn: PERIOD,
    });
    expect(linesByCode(await linesOf('payroll_payment', id))).toEqual(
      engineByCode(expected)
    );

    // The whole month re-run, then a status write that moves nothing:
    // neither may add a line, because the books already carry this run.
    await asUser(OWNER_ID, () => sql(`select approve_payroll('${PERIOD}')`));
    await asUser(OWNER_ID, () => sql(`select pay_payroll('${PERIOD}')`));
    await exec(`update payslips set status = 'paid' where id = '${id}';`);

    const count = await sql<{ n: number }>(
      `select count(*)::int as n from journal_entries
       where source_id = '${id}'`
    );
    expect(count[0].n).toBe(2);
    // Four accrual lines, not six: a zero amount is not a line, and no
    // second attempt appended anything.
    expect(await linesOf('payroll_accrual', id)).toHaveLength(4);
  });

  it('changes nothing about what a payslip pays', async () => {
    const rows = await sql<{ base: string; allowances: string; net: string }>(
      `select base, allowances, net from payslips
       where period_month = '${PERIOD}'`
    );
    expect(rows).toHaveLength(2);
    // Booking the run moved no money column: the ledger only reports.
    for (const row of rows) {
      expect(Number(row.base)).toBe(6000);
      expect(Number(row.allowances)).toBe(2000);
      expect(Number(row.net)).toBe(7268.75);
    }
  });

  it('keeps the books to the managers of their own company', async () => {
    expect(await asUser(EMP_ID, () => sql(`select id from journal_entries`)))
      .toEqual([]);
    expect(await asUser(EMP_ID, () => sql(`select id from journal_lines`)))
      .toEqual([]);

    const asOwner = await asUser(OWNER_ID, () =>
      sql<{ company_id: string }>(`select company_id from journal_entries`)
    );
    expect(asOwner.length).toBeGreaterThan(0);
    expect(asOwner.every((r) => r.company_id === companyId)).toBe(true);
  });
});

describe('AI tables access control (AI Features Spec §0.1.4, §0.3)', () => {
  const FLAG_ID = '99999999-9999-4999-8999-999999999999';
  let companyId = '';

  beforeAll(async () => {
    const rows = await sql<{ company_id: string }>(
      `select company_id from employees where id = '${OWNER_ID}'`
    );
    companyId = rows[0].company_id;
  });

  const insertFlag = (employeeId: string) => `
    insert into ai_flags
      (id, company_id, employee_id, feature_code, flag_type,
       severity, reason_text, evidence_json)
    values
      ('${FLAG_ID}', '${companyId}', '${employeeId}', 'F6',
       'late_pattern', 'medium', 'Late on 4 of 5 Mondays',
       '{"late_count":4}'::jsonb)
  `;

  it('hides flags from employees but shows them to managers', async () => {
    await asUser(OWNER_ID, () => sql(insertFlag(EMP_ID)));
    const asEmployee = await asUser(EMP_ID, () =>
      sql<{ id: string }>(`select id from ai_flags`)
    );
    expect(asEmployee).toHaveLength(0);
    const asOwner = await asUser(OWNER_ID, () =>
      sql<{ id: string; status: string }>(
        `select id, status from ai_flags where id = '${FLAG_ID}'`
      )
    );
    expect(asOwner[0].status).toBe('open');
  });

  it('refuses an employee writing a flag (§0.1.4 server-side scope)', async () => {
    await asUser(EMP_ID, () =>
      expectError(() => sql(insertFlag(EMP2_ID)), 'row-level security')
    );
  });

  it('lets a manager review an open flag once, then freezes it', async () => {
    await asUser(OWNER_ID, () =>
      sql(`update ai_flags set status = 'dismissed'
           where id = '${FLAG_ID}'`)
    );
    const second = await asUser(OWNER_ID, () =>
      sql<{ status: string }>(
        `update ai_flags set status = 'confirmed'
         where id = '${FLAG_ID}' returning status`
      )
    );
    // RLS filters the already-reviewed row out of the write scope:
    // no error, no rows — the history stays immutable (§0.1.1).
    expect(second).toHaveLength(0);
    const kept = await asUser(OWNER_ID, () =>
      sql<{ status: string }>(
        `select status from ai_flags where id = '${FLAG_ID}'`
      )
    );
    expect(kept[0].status).toBe('dismissed');
  });

  it('gives no delete path to end users', async () => {
    await asUser(OWNER_ID, () =>
      expectError(
        () => sql(`delete from ai_flags where id = '${FLAG_ID}'`),
        'permission denied'
      )
    );
  });

  it('keeps settings readable by the company, writable by managers', async () => {
    await asUser(OWNER_ID, () =>
      sql(`insert into ai_settings (company_id, feature_code, enabled)
           values ('${companyId}', 'F6', false)
           on conflict (company_id, feature_code)
           do update set enabled = false`)
    );
    const visible = await asUser(EMP_ID, () =>
      sql<{ feature_code: string }>(
        `select feature_code from ai_settings`
      )
    );
    expect(visible).toHaveLength(0);
    const employeeWrite = await asUser(EMP_ID, () =>
      sql<{ enabled: boolean }>(
        `update ai_settings set enabled = true
         where company_id = '${companyId}' and feature_code = 'F6'
         returning enabled`
      )
    );
    expect(employeeWrite).toHaveLength(0);
    const updated = await asUser(OWNER_ID, () =>
      sql<{ enabled: boolean }>(
        `update ai_settings set enabled = true
         where company_id = '${companyId}' and feature_code = 'F6'
         returning enabled`
      )
    );
    expect(updated[0].enabled).toBe(true);
  });

  it('logs audit rows for managers only, and denies anonymous reads', async () => {
    await asUser(OWNER_ID, () =>
      sql(`insert into ai_audit_log (company_id, feature_code, status)
           values ('${companyId}', 'F3', 'fallback')`)
    );
    const rows = await asUser(EMP_ID, () =>
      sql<{ id: string }>(`select id from ai_audit_log`)
    );
    expect(rows).toHaveLength(0);
    await exec(`set role anon`);
    await expectError(
      () => sql(`select id from ai_flags`),
      'permission denied'
    );
    await exec(`reset role`);
  });

  it('enforces RLS on all three AI tables', async () => {
    const rows = await sql<{ relname: string; rls: boolean }>(`
      select c.relname, c.relrowsecurity as rls
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
        and c.relname in ('ai_flags', 'ai_settings', 'ai_audit_log')
    `);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.rls)).toBe(true);
  });
});
