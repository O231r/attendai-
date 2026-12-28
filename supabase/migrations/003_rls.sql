-- AttendAI Row Level Security — ATTENDAI_SPEC.md Section 4.1.
-- Rule: employees see their own rows; managers/owners see
-- everything in their company_id; nobody sees another company.
-- Both USING (read/update) and WITH CHECK (insert) are written.
--
-- Write paths that must bypass normal policies (attendance
-- check-in, breaks, leave decisions) go through security
-- definer RPCs — the tables themselves grant NO direct
-- write to employees (Section 4.1: "Employees cannot INSERT
-- into attendance_logs directly").

begin;

---------------------------------------------------------------------------
-- Drop THIS file's policies first so it can be re-run safely.
-- (A bare `create policy` errors with "policy already exists",
--  which is exactly what happens when you paste a fixed
--  version over an old one.)
--
-- Scoped to the tables below, deliberately. An earlier version
-- dropped every policy in the schema, which meant re-running this
-- file silently deleted policies created by LATER migrations —
-- re-pasting 003 over a database that already had 005 applied
-- would leave webauthn_credentials with RLS on and no policy,
-- which fails closed: nobody could enrol a biometric, and the
-- failure looks like "WebAuthn is broken" rather than "you ran
-- the files out of order".
---------------------------------------------------------------------------

do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in (
        'companies', 'employees', 'branches', 'shifts',
        'shift_assignments', 'attendance_logs', 'breaks',
        'leave_requests', 'contracts', 'payslips', 'finance_bills',
        'notifications', 'audit_log'
      )
  loop
    execute format(
      'drop policy if exists %I on %I.%I',
      p.policyname, p.schemaname, p.tablename
    );
  end loop;
end $$;

---------------------------------------------------------------------------
-- grants: least privilege per table
---------------------------------------------------------------------------

-- Re-running would otherwise fail on "already granted"; reset
-- first, then grant the exact privileges each table needs.
revoke all on companies, employees, branches, shifts, shift_assignments,
  attendance_logs, breaks, leave_requests, contracts, payslips,
  finance_bills, notifications, audit_log
  from anon, authenticated;

grant select, update on companies to authenticated;
-- `delete` matches the employees_delete_managers policy below;
-- without the table privilege the policy alone cannot delete.
grant select, update, delete on employees to authenticated;
-- Manager writes (the policies below already restrict rows to
-- manager-owned companies). These three were select-only here
-- and only gained write privileges in 011_grants.sql, so a
-- project that stopped at 003 — or re-ran 003 afterwards, whose
-- REVOKE above wipes them — failed every shift/branch write
-- with "permission denied". Grant them here so 003 is safe to
-- re-run on its own; 011 and 012 repeat them harmlessly.
grant select, insert, update, delete on branches to authenticated;
grant select, insert, update, delete on shifts to authenticated;
grant select, insert, update, delete on shift_assignments to authenticated;
grant select on attendance_logs to authenticated;
grant select on breaks to authenticated;
grant select, insert on leave_requests to authenticated;
grant select, insert, update, delete on contracts to authenticated;
grant select, insert, update, delete on payslips to authenticated;
grant select, insert, update, delete on finance_bills to authenticated;
grant select on notifications to authenticated;
grant select on audit_log to authenticated;

---------------------------------------------------------------------------
-- companies
---------------------------------------------------------------------------
alter table companies enable row level security;

create policy "companies_select_own"
  on companies for select
  to authenticated
  using (id = current_company_id());

create policy "companies_update_managers"
  on companies for update
  to authenticated
  using (id = current_company_id() and is_manager())
  with check (id = current_company_id() and is_manager());

---------------------------------------------------------------------------
-- employees
---------------------------------------------------------------------------
alter table employees enable row level security;

create policy "employees_select_own_or_company"
  on employees for select
  to authenticated
  using (
    id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  );

create policy "employees_update_own_or_company"
  on employees for update
  to authenticated
  using (
    id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  )
  with check (
    id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  );

-- NOTE: no INSERT policy on employees. Rows are created only by the
-- handle_new_user() trigger (or the service role for invites). A
-- self-insert policy would let anyone create an employee row with
-- role='owner' pointing at any company_id — tenant takeover.
-- Privileged column changes (role, company_id, leave_balance,
-- salary, status) are additionally blocked for non-managers by the
-- guard_employee_update() trigger in 002_functions.sql.

create policy "employees_delete_managers"
  on employees for delete
  to authenticated
  using (company_id = current_company_id() and is_manager());

---------------------------------------------------------------------------
-- branches (geofence locations)
---------------------------------------------------------------------------
alter table branches enable row level security;

create policy "branches_select_company"
  on branches for select
  to authenticated
  using (company_id = current_company_id());

create policy "branches_manage_managers"
  on branches for all
  to authenticated
  using (company_id = current_company_id() and is_manager())
  with check (company_id = current_company_id() and is_manager());

---------------------------------------------------------------------------
-- shifts
---------------------------------------------------------------------------
alter table shifts enable row level security;

create policy "shifts_select_company"
  on shifts for select
  to authenticated
  using (company_id = current_company_id());

create policy "shifts_manage_managers"
  on shifts for all
  to authenticated
  using (company_id = current_company_id() and is_manager())
  with check (company_id = current_company_id() and is_manager());

---------------------------------------------------------------------------
-- shift_assignments
---------------------------------------------------------------------------
alter table shift_assignments enable row level security;

create policy "assignments_select_own_or_company"
  on shift_assignments for select
  to authenticated
  using (
    employee_id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  );

create policy "assignments_manage_managers"
  on shift_assignments for all
  to authenticated
  using (company_id = current_company_id() and is_manager())
  with check (company_id = current_company_id() and is_manager());

---------------------------------------------------------------------------
-- attendance_logs — READ via policies, WRITE via RPC only
---------------------------------------------------------------------------
alter table attendance_logs enable row level security;

create policy "attendance_select_own_or_company"
  on attendance_logs for select
  to authenticated
  using (
    employee_id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  );

-- No INSERT/UPDATE/DELETE policies: check-in and check-out
-- go through the check_in()/check_out() security definer
-- functions, so client-tampered writes are impossible.

---------------------------------------------------------------------------
-- breaks — READ via policies, WRITE via RPC only
---------------------------------------------------------------------------
alter table breaks enable row level security;

create policy "breaks_select_own_or_company"
  on breaks for select
  to authenticated
  using (
    employee_id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  );

-- No write policies: start_break()/end_break() RPCs only.

---------------------------------------------------------------------------
-- leave_requests
---------------------------------------------------------------------------
alter table leave_requests enable row level security;

create policy "leaves_select_own_or_company"
  on leave_requests for select
  to authenticated
  using (
    employee_id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  );

create policy "leaves_insert_self"
  on leave_requests for insert
  to authenticated
  with check (
    employee_id = auth.uid()
    and company_id = current_company_id()
  );

-- status is force-set to 'pending' by the guard_leave_insert()
-- trigger (002_functions.sql): the anon key is public, so RLS
-- alone cannot stop an employee posting their own leave as
-- 'approved' and skipping the balance deduction.

---------------------------------------------------------------------------
-- contracts
---------------------------------------------------------------------------
alter table contracts enable row level security;

create policy "contracts_select_own_or_company"
  on contracts for select
  to authenticated
  using (
    employee_id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  );

create policy "contracts_manage_managers"
  on contracts for all
  to authenticated
  using (company_id = current_company_id() and is_manager())
  with check (company_id = current_company_id() and is_manager());

---------------------------------------------------------------------------
-- payslips
---------------------------------------------------------------------------
alter table payslips enable row level security;

create policy "payslips_select_own_or_company"
  on payslips for select
  to authenticated
  using (
    employee_id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  );

create policy "payslips_manage_managers"
  on payslips for all
  to authenticated
  using (company_id = current_company_id() and is_manager())
  with check (company_id = current_company_id() and is_manager());

---------------------------------------------------------------------------
-- finance_bills — managers only (not employees)
---------------------------------------------------------------------------
alter table finance_bills enable row level security;

create policy "bills_select_company_managers"
  on finance_bills for select
  to authenticated
  using (company_id = current_company_id() and is_manager());

create policy "bills_manage_managers"
  on finance_bills for all
  to authenticated
  using (company_id = current_company_id() and is_manager())
  with check (company_id = current_company_id() and is_manager());

---------------------------------------------------------------------------
-- notifications
---------------------------------------------------------------------------
alter table notifications enable row level security;

create policy "notifications_select_own_or_company"
  on notifications for select
  to authenticated
  using (
    employee_id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  );

-- Writes happen inside definer RPCs (e.g. decide_leave)
-- and the Phase 5 notification service.

---------------------------------------------------------------------------
-- audit_log — managers can review their company's audit trail
---------------------------------------------------------------------------
alter table audit_log enable row level security;

create policy "audit_select_company_managers"
  on audit_log for select
  to authenticated
  using (company_id = current_company_id() and is_manager());

commit;
