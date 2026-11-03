-- AttendAI payroll ledger — double-entry books for money (reporting only).
-- Run after 009_ai_tables.sql.
--
-- The rule this file enforces: a salary is an expense the company owes
-- when a run is APPROVED, and cash that leaves the bank when it is PAID.
-- Those are two events, so they are two entries:
--
--   approval: Dr 5000 basic / 5010 allowances / 5020 overtime
--             Cr 5030 unpaid-absence reversal, 2110 GOSI withheld,
--                2100 net salaries payable
--   payment:  Dr 2100 net salaries payable   Cr 1010 bank
--
-- Nothing here can change what an employee is paid: the trigger only
-- reads a payslip, and the payslip state machine stays in 007_payroll.sql.
-- One accrual and one payment per payslip is a database constraint
-- (unique (source, source_id)), so re-approving or re-paying a run can
-- never bill the company twice.
--
-- Employer-side GOSI is deliberately absent: a payslip carries no such
-- figure, and an invented rate does not belong on a financial document.
--
-- The mirror of all this in TypeScript is lib/accounting/ledger.ts, used
-- by Local Mode and by the reports. Keep the two in step — the SQL tests
-- for this file assert the same postings the engine produces.

begin;

create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  code text not null,
  name_en text not null,
  name_ar text not null,
  kind text not null check (kind in ('asset', 'liability', 'expense')),
  unique (company_id, code)
);

create table if not exists journal_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  occurred_on date not null,
  source text not null
    check (source in ('payroll_accrual', 'payroll_payment')),
  -- The payslip this entry books. Cascade keeps a deleted draft from
  -- leaving orphan money behind; approved/paid rows are never deleted.
  source_id uuid not null references payslips(id) on delete cascade,
  memo text not null,
  created_at timestamptz not null default now(),
  unique (source, source_id)
);

create index if not exists journal_entries_company_date_idx
  on journal_entries (company_id, occurred_on desc);

create table if not exists journal_lines (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references journal_entries(id) on delete cascade,
  account_code text not null,
  -- A line carries one side. Both non-zero would be two lines.
  debit numeric(12,2) not null default 0 check (debit >= 0),
  credit numeric(12,2) not null default 0 check (credit >= 0),
  unique (entry_id, account_code)
);

create index if not exists journal_lines_entry_idx
  on journal_lines (entry_id);

---------------------------------------------------------------------------
-- The chart of accounts, in one place.
---------------------------------------------------------------------------
create or replace function account_seed()
returns table (code text, name_en text, name_ar text, kind text)
language sql
stable
as $$
  select * from (values
    ('1010'::text, 'Bank — payroll account'::text,
     'البنك — حساب الرواتب'::text, 'asset'::text),
    ('2100', 'Net salaries payable',
     'صافي الرواتب المستحقة', 'liability'),
    ('2110', 'GOSI withheld payable',
     'حصة الموظف بالتأمينات مستحقة', 'liability'),
    ('5000', 'Basic salary expense',
     'مصروف الراتب الأساسي', 'expense'),
    ('5010', 'Allowances expense',
     'مصروف البدلات', 'expense'),
    ('5020', 'Overtime expense',
     'مصروف العمل الإضافي', 'expense'),
    ('5030', 'Unpaid absence reversal',
     'عكس أيام الغياب غير المدفوعة', 'expense')
  ) as t(code, name_en, name_ar, kind);
$$;

create or replace function ensure_chart_of_accounts(p_company uuid)
returns void
language sql
security invoker
set search_path = public
as $$
  insert into accounts (company_id, code, name_en, name_ar, kind)
  select p_company, s.code, s.name_en, s.name_ar, s.kind
  from account_seed() s
  on conflict (company_id, code) do nothing;
$$;

---------------------------------------------------------------------------
-- book_payroll_entry() — the AFTER UPDATE trigger on payslips.
--
-- Fires only when status actually moves, and SECURITY DEFINER because
-- the manager running approve/pay has no write grant on the books:
-- money is recorded by the database, never typed in from a client.
---------------------------------------------------------------------------
create or replace function book_payroll_entry()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry uuid;
  v_employee text;
begin
  if new.status = old.status then
    return new;
  end if;
  if new.status not in ('approved', 'paid') then
    return new;
  end if;

  perform ensure_chart_of_accounts(new.company_id);

  select coalesce(full_name, 'Employee') into v_employee
  from employees
  where id = new.employee_id;

  if new.status = 'approved' then
    -- The cost belongs to the month the salary was earned, not the day
    -- someone clicked Approve.
    insert into journal_entries (company_id, occurred_on, source, source_id, memo)
    values (
      new.company_id,
      (date_trunc('month', new.period_month) + interval '1 month - 1 day')::date,
      'payroll_accrual',
      new.id,
      new.period_month::text || ' — ' || v_employee
    )
    on conflict (source, source_id) do nothing
    returning id into v_entry;

    if v_entry is not null then
      insert into journal_lines (entry_id, account_code, debit, credit)
      select v_entry, l.account_code, l.debit, l.credit
      from (values
        ('5000'::text, coalesce(new.base, 0), 0::numeric),
        ('5010', coalesce(new.allowances, 0), 0),
        ('5020', coalesce(new.overtime, 0), 0),
        ('5030', 0, coalesce(new.deductions, 0)),
        ('2110', 0, coalesce(new.gosi_employee, 0)),
        ('2100', 0, coalesce(new.net, 0))
      ) as l(account_code, debit, credit)
      where l.debit > 0 or l.credit > 0;
    end if;

  elsif new.status = 'paid' then
    insert into journal_entries (company_id, occurred_on, source, source_id, memo)
    values (
      new.company_id,
      coalesce(new.paid_at::date, current_date),
      'payroll_payment',
      new.id,
      new.period_month::text || ' — ' || v_employee
    )
    on conflict (source, source_id) do nothing
    returning id into v_entry;

    if v_entry is not null then
      insert into journal_lines (entry_id, account_code, debit, credit)
      select v_entry, l.account_code, l.debit, l.credit
      from (values
        ('2100'::text, coalesce(new.net, 0), 0::numeric),
        ('1010', 0, coalesce(new.net, 0))
      ) as l(account_code, debit, credit)
      where l.debit > 0 or l.credit > 0;
    end if;
  end if;

  return new;
end $$;

drop trigger if exists payslips_book_entry on payslips;
create trigger payslips_book_entry
  after update of status on payslips
  for each row
  execute function book_payroll_entry();

-- Every company opens with the same chart, so a ledger read never has
-- to guess which accounts exist.
create or replace function seed_company_accounts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform ensure_chart_of_accounts(new.id);
  return new;
end $$;

drop trigger if exists companies_book_accounts on companies;
create trigger companies_book_accounts
  after insert on companies
  for each row
  execute function seed_company_accounts();

-- Companies that already exist get the chart now.
select ensure_chart_of_accounts(id) from companies;

---------------------------------------------------------------------------
-- grants + RLS: money is company data, managers read it, nothing is
-- editable from a client (the trigger is the only writer).
---------------------------------------------------------------------------
revoke all on accounts, journal_entries, journal_lines from anon;
revoke all on accounts, journal_entries, journal_lines from authenticated;

grant select on accounts, journal_entries, journal_lines to authenticated;
grant execute on function account_seed() to authenticated;
grant execute on function ensure_chart_of_accounts(uuid) to authenticated;

alter table accounts enable row level security;
alter table journal_entries enable row level security;
alter table journal_lines enable row level security;

drop policy if exists "accounts_select_managers" on accounts;
create policy "accounts_select_managers"
  on accounts for select
  to authenticated
  using (company_id = current_company_id() and is_manager());

drop policy if exists "journal_entries_select_managers" on journal_entries;
create policy "journal_entries_select_managers"
  on journal_entries for select
  to authenticated
  using (company_id = current_company_id() and is_manager());

-- Lines are read through their entry; a manager sees the whole company,
-- an employee (or another tenant) sees nothing.
drop policy if exists "journal_lines_select_managers" on journal_lines;
create policy "journal_lines_select_managers"
  on journal_lines for select
  to authenticated
  using (
    exists (
      select 1 from journal_entries e
      where e.id = entry_id
        and e.company_id = current_company_id()
        and is_manager()
    )
  );

commit;
