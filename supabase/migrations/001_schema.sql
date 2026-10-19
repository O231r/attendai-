-- AttendAI schema — ATTENDAI_SPEC.md Section 4.
-- Run in order: 001_schema.sql → 002_functions.sql → 003_rls.sql
--
-- Rules (Section 8, bug #1): every column a client may
-- omit is nullable or has a default. UUID keys everywhere.
-- Every table has company_id for multi-tenancy.

begin;

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_ar text,
  cr_number text,
  logo_url text,                               -- ATTENDAI extension (not in spec §4.1)
  timezone text not null default 'Asia/Riyadh',
  weekend_days int[] not null default '{5,6}',      -- Fri, Sat
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- employees (1:1 with auth.users via id)
create table if not exists employees (
  id uuid primary key references auth.users(id) on delete cascade,
  company_id uuid references companies(id),
  full_name text,
  full_name_ar text,
  email text,
  phone text,
  role text not null default 'employee' check (role in ('owner','manager','employee')),
  department text,
  position text,
  nationality text default 'Saudi',   -- nullable with default (bug #1)
  national_id_iqama text,
  hire_date date,
  status text not null default 'active' check (status in ('active','inactive','terminated')),
  leave_balance numeric default 21,
  base_salary numeric(12,2),
  housing_allowance numeric(12,2) default 0,
  transport_allowance numeric(12,2) default 0,
  other_allowance numeric(12,2) default 0,
  manager_id uuid references employees(id),
  avatar_url text,
  created_at timestamptz not null default now()
);

-- geofence locations
create table if not exists branches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  name text not null,
  lat double precision not null,
  lng double precision not null,
  radius_m int not null default 100,
  -- md5(random()...) keeps this pgcrypto-free: gen_random_bytes()
  -- only exists when the pgcrypto extension is enabled, which is
  -- not guaranteed on a fresh Supabase project.
  qr_secret text not null default md5(random()::text || clock_timestamp()::text),
  created_at timestamptz not null default now()
);

create table if not exists shifts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  name text not null,
  start_time time not null,
  end_time time not null,
  grace_minutes int not null default 10,
  crosses_midnight boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists shift_assignments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  shift_id uuid not null references shifts(id),
  branch_id uuid references branches(id),
  work_date date not null,
  unique (employee_id, work_date)
);

create table if not exists attendance_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  work_date date not null,
  check_in_at timestamptz,
  check_out_at timestamptz,
  method text check (method in ('gps','qr','biometric','manual')),
  lat double precision,
  lng double precision,
  accuracy_m numeric,
  distance_m numeric,
  status text default 'present' check (status in ('present','late','absent','leave','holiday')),
  late_minutes int default 0,
  worked_minutes int default 0,
  notes text,
  unique (employee_id, work_date)
);

-- ONE break per day, max 60 minutes
create table if not exists breaks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  work_date date not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  unique (employee_id, work_date)
);

create table if not exists leave_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  type text not null check (type in ('annual','sick','unpaid','marriage','bereavement','maternity','hajj','exam','other')),
  start_date date not null,
  end_date date not null,
  days numeric not null,
  reason text,
  attachment_url text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  decided_by uuid references employees(id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now()
);

create table if not exists contracts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  type text not null check (type in ('fixed','indefinite')),
  start_date date not null,
  end_date date,
  probation_days int default 90,
  document_url text,
  status text not null default 'active' check (status in ('active','expiring','expired','terminated')),
  renewal_notified_at timestamptz
);

create table if not exists payslips (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid not null references employees(id) on delete cascade,
  period_month date not null,                   -- first day of month
  base numeric(12,2),
  allowances numeric(12,2),
  overtime numeric(12,2) default 0,
  deductions numeric(12,2) default 0,
  gosi_employee numeric(12,2) default 0,
  net numeric(12,2),
  status text default 'draft' check (status in ('draft','approved','paid')),
  paid_at timestamptz,
  unique (employee_id, period_month)
);

create table if not exists finance_bills (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  title text not null,
  category text,
  amount numeric(12,2) not null,
  due_date date,
  status text default 'unpaid' check (status in ('unpaid','paid','overdue')),
  paid_at timestamptz
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  employee_id uuid references employees(id) on delete cascade,
  channel text check (channel in ('in_app','whatsapp','email')),
  title text,
  body text,
  read_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists audit_log (
  id bigserial primary key,
  company_id uuid,
  actor_id uuid,
  action text,
  entity text,
  entity_id uuid,
  meta jsonb,
  created_at timestamptz not null default now()
);

-- Backfill columns added after the initial release.
-- `create table if not exists` does nothing when the table already
-- exists, so re-running this file on an existing project needs the
-- explicit ALTERs below. Both are idempotent.
alter table branches add column if not exists created_at timestamptz not null default now();
alter table shifts   add column if not exists created_at timestamptz not null default now();
alter table companies add column if not exists logo_url text;

-- Indexes for the hot paths (dashboard, today's lists)
create index if not exists idx_attendance_logs_company_date
  on attendance_logs (company_id, work_date);
create index if not exists idx_attendance_logs_employee_date
  on attendance_logs (employee_id, work_date);
create index if not exists idx_breaks_company_date
  on breaks (company_id, work_date);
create index if not exists idx_leaves_company_status
  on leave_requests (company_id, status);
create index if not exists idx_contracts_company_end
  on contracts (company_id, end_date);
create index if not exists idx_employees_company
  on employees (company_id);
create index if not exists idx_shift_assignments_employee_date
  on shift_assignments (employee_id, work_date);
create index if not exists idx_notifications_company
  on notifications (company_id, created_at desc);
create index if not exists idx_audit_log_company
  on audit_log (company_id, created_at desc);

commit;
