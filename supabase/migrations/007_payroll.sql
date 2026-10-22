-- AttendAI payroll (FR-9.1, FR-9.2).
-- Run after 006_realtime.sql.
--
-- Payroll is money, so the state machine lives in the database
-- rather than in the browser:
--
--   draft → approved → paid
--
-- and nothing moves backwards. A re-run of the generator may update
-- a draft (attendance changed), but must never rewrite an approved
-- or paid amount — that is how someone gets transferred a different
-- number than the one that was signed off.

begin;

-- The payslip is a snapshot, not a view. Once an employee is paid,
-- the day counts that produced the amount must not change when the
-- attendance table is edited later. Storing them also lets the
-- employee's own copy explain its arithmetic.
alter table payslips
  add column if not exists present_days int not null default 0,
  add column if not exists absent_days int not null default 0,
  add column if not exists unpaid_leave_days int not null default 0,
  add column if not exists overtime_hours numeric(6,2) not null default 0;

---------------------------------------------------------------------------
-- save_payroll_draft(period, rows)
--
-- Upserts the computed draft for a month in one transaction, and
-- removes drafts for employees who are no longer in the run. Rows
-- already approved or paid are left exactly as they are.
---------------------------------------------------------------------------
create or replace function save_payroll_draft(
  p_period date,
  p_rows jsonb
)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_company uuid := current_company_id();
  v_count int := 0;
begin
  if v_company is null or not is_manager() then
    raise exception 'forbidden';
  end if;

  if p_period <> date_trunc('month', p_period)::date then
    raise exception 'period_not_month_start';
  end if;

  drop table if exists _payroll_rows;
  create temp table _payroll_rows on commit drop as
  select
    (r->>'employee_id')::uuid as employee_id,
    coalesce((r->>'base')::numeric, 0) as base,
    coalesce((r->>'allowances')::numeric, 0) as allowances,
    coalesce((r->>'overtime')::numeric, 0) as overtime,
    coalesce((r->>'deductions')::numeric, 0) as deductions,
    coalesce((r->>'gosi_employee')::numeric, 0) as gosi_employee,
    coalesce((r->>'net')::numeric, 0) as net,
    coalesce((r->>'present_days')::int, 0) as present_days,
    coalesce((r->>'absent_days')::int, 0) as absent_days,
    coalesce((r->>'unpaid_leave_days')::int, 0) as unpaid_leave_days,
    coalesce((r->>'overtime_hours')::numeric, 0) as overtime_hours
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r;

  -- A manager may only write payslips for their own employees. The
  -- FK proves the employee exists, not that they belong to this
  -- company, so check it explicitly.
  if exists (
    select 1 from _payroll_rows r
    where not exists (
      select 1 from employees e
      where e.id = r.employee_id and e.company_id = v_company
    )
  ) then
    raise exception 'employee_not_in_company';
  end if;

  insert into payslips (
    company_id, employee_id, period_month,
    base, allowances, overtime, deductions, gosi_employee, net,
    present_days, absent_days, unpaid_leave_days, overtime_hours,
    status
  )
  select
    v_company, r.employee_id, p_period,
    r.base, r.allowances, r.overtime, r.deductions, r.gosi_employee, r.net,
    r.present_days, r.absent_days, r.unpaid_leave_days, r.overtime_hours,
    'draft'
  from _payroll_rows r
  on conflict (employee_id, period_month) do update
    set base = excluded.base,
        allowances = excluded.allowances,
        overtime = excluded.overtime,
        deductions = excluded.deductions,
        gosi_employee = excluded.gosi_employee,
        net = excluded.net,
        present_days = excluded.present_days,
        absent_days = excluded.absent_days,
        unpaid_leave_days = excluded.unpaid_leave_days,
        overtime_hours = excluded.overtime_hours
    where payslips.status = 'draft'
      and payslips.company_id = v_company;

  select count(*) into v_count from _payroll_rows;

  -- Drafts for people who dropped out of the run (deleted, or no
  -- longer payable). Approved and paid rows are history and stay.
  delete from payslips p
  where p.company_id = v_company
    and p.period_month = p_period
    and p.status = 'draft'
    and not exists (
      select 1 from _payroll_rows r where r.employee_id = p.employee_id
    );

  return v_count;
end $$;

---------------------------------------------------------------------------
-- set_payslip_status(id, status)
--
-- Single-row transition with the same guard, for the per-row buttons.
---------------------------------------------------------------------------
create or replace function set_payslip_status(
  p_id uuid,
  p_status text
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_company uuid := current_company_id();
  v_current text;
begin
  if v_company is null or not is_manager() then
    raise exception 'forbidden';
  end if;
  if p_status not in ('approved', 'paid') then
    raise exception 'invalid_status';
  end if;

  select status into v_current
  from payslips
  where id = p_id and company_id = v_company;

  if v_current is null then
    raise exception 'payslip_not_found';
  end if;

  -- Only forward, one step at a time.
  if p_status = 'approved' and v_current <> 'draft' then
    raise exception 'invalid_transition';
  end if;
  if p_status = 'paid' and v_current <> 'approved' then
    raise exception 'invalid_transition';
  end if;

  update payslips
  set status = p_status,
      paid_at = case when p_status = 'paid' then now() else paid_at end
  where id = p_id and company_id = v_company;
end $$;

---------------------------------------------------------------------------
-- approve_payroll(period) / pay_payroll(period)
--
-- The whole-month buttons. They refuse to skip the review step: a
-- draft cannot jump straight to paid.
---------------------------------------------------------------------------
create or replace function approve_payroll(p_period date)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_company uuid := current_company_id();
  v_count int;
begin
  if v_company is null or not is_manager() then
    raise exception 'forbidden';
  end if;

  update payslips
  set status = 'approved'
  where company_id = v_company
    and period_month = p_period
    and status = 'draft';

  get diagnostics v_count = row_count;
  return v_count;
end $$;

create or replace function pay_payroll(p_period date)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_company uuid := current_company_id();
  v_count int;
begin
  if v_company is null or not is_manager() then
    raise exception 'forbidden';
  end if;

  update payslips
  set status = 'paid', paid_at = now()
  where company_id = v_company
    and period_month = p_period
    and status = 'approved';

  get diagnostics v_count = row_count;
  return v_count;
end $$;

grant execute on function save_payroll_draft(date, jsonb) to authenticated;
grant execute on function set_payslip_status(uuid, text) to authenticated;
grant execute on function approve_payroll(date) to authenticated;
grant execute on function pay_payroll(date) to authenticated;

commit;
