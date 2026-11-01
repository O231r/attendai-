-- AttendAI AI features — shared tables from the AI Features Spec §0.3.
-- Run after 008_notifications_workflows.sql.
--
-- 1. ai_settings: per-company feature switches + thresholds (§Testing/Rollout).
-- 2. ai_flags:   explainable flags raised by F1/F2/F6 (and F4 review hints),
--                always human-reviewed (spec §0.1.1).
-- 3. ai_audit_log: every AI call is logged (spec §0.1.5).
--
-- RLS: these tables describe people; visibility is manager/owner only,
-- never peers (spec §0.1.4 + F6 acceptance). Server code writes with
-- the service role where needed; authenticated clients may review.

begin;

create table if not exists ai_settings (
  company_id uuid not null references companies(id) on delete cascade,
  feature_code text not null
    check (feature_code in ('F1','F2','F3','F4','F5','F6','F7','F8')),
  enabled boolean not null default true,
  thresholds_json jsonb not null default '{}'::jsonb,
  model_name text not null default 'rules',
  language_default text not null default 'ar'
    check (language_default in ('ar','en')),
  updated_at timestamptz not null default now(),
  primary key (company_id, feature_code)
);

create table if not exists ai_flags (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  employee_id uuid references employees(id) on delete set null,
  feature_code text not null
    check (feature_code in ('F1','F2','F3','F4','F5','F6','F7','F8')),
  flag_type text not null,
  severity text not null default 'medium'
    check (severity in ('low','medium','high')),
  reason_text text not null,
  evidence_json jsonb not null default '{}'::jsonb,
  status text not null default 'open'
    check (status in ('open','reviewed','dismissed','confirmed')),
  reviewed_by uuid references employees(id) on delete set null,
  reviewed_at timestamptz,
  reviewer_note text,
  created_at timestamptz not null default now()
);

create index if not exists ai_flags_company_status_idx
  on ai_flags (company_id, status, created_at desc);

create index if not exists ai_flags_employee_type_idx
  on ai_flags (company_id, employee_id, flag_type, created_at desc);

create table if not exists ai_audit_log (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  feature_code text not null
    check (feature_code in ('F1','F2','F3','F4','F5','F6','F7','F8')),
  user_id uuid references employees(id) on delete set null,
  role text,
  input_summary text,
  output_summary text,
  model_used text,
  latency_ms integer,
  cost_estimate numeric(10,4),
  status text not null default 'ok' check (status in ('ok','error','fallback'))
);

create index if not exists ai_audit_company_time_idx
  on ai_audit_log (company_id, occurred_at desc);

---------------------------------------------------------------------------
-- grants + RLS: least privilege, managers only
---------------------------------------------------------------------------
revoke all on ai_settings, ai_flags, ai_audit_log from anon;
revoke all on ai_settings, ai_flags, ai_audit_log from authenticated;

grant select on ai_settings, ai_flags, ai_audit_log to authenticated;
grant insert, update on ai_flags to authenticated;
grant update on ai_settings to authenticated;
grant insert on ai_settings, ai_audit_log to authenticated;

alter table ai_settings enable row level security;
alter table ai_flags enable row level security;
alter table ai_audit_log enable row level security;

drop policy if exists "ai_settings_select_managers" on ai_settings;
create policy "ai_settings_select_managers"
  on ai_settings for select
  to authenticated
  using (company_id = current_company_id() and is_manager());

drop policy if exists "ai_settings_update_managers" on ai_settings;
create policy "ai_settings_update_managers"
  on ai_settings for update
  to authenticated
  using (company_id = current_company_id() and is_manager())
  with check (company_id = current_company_id() and is_manager());

drop policy if exists "ai_settings_insert_managers" on ai_settings;
create policy "ai_settings_insert_managers"
  on ai_settings for insert
  to authenticated
  with check (company_id = current_company_id() and is_manager());

drop policy if exists "ai_flags_select_managers" on ai_flags;
create policy "ai_flags_select_managers"
  on ai_flags for select
  to authenticated
  using (company_id = current_company_id() and is_manager());

drop policy if exists "ai_flags_insert_managers" on ai_flags;
create policy "ai_flags_insert_managers"
  on ai_flags for insert
  to authenticated
  with check (company_id = current_company_id() and is_manager());

-- Review transitions only touch open rows owned by the company, and
-- the reviewer must belong to the company (spec §0.1.4).
drop policy if exists "ai_flags_update_managers" on ai_flags;
create policy "ai_flags_update_managers"
  on ai_flags for update
  to authenticated
  using (
    company_id = current_company_id()
    and is_manager()
    and status = 'open'
  )
  with check (company_id = current_company_id() and is_manager());

drop policy if exists "ai_audit_select_managers" on ai_audit_log;
create policy "ai_audit_select_managers"
  on ai_audit_log for select
  to authenticated
  using (company_id = current_company_id() and is_manager());

drop policy if exists "ai_audit_insert_managers" on ai_audit_log;
create policy "ai_audit_insert_managers"
  on ai_audit_log for insert
  to authenticated
  with check (company_id = current_company_id() and is_manager());

commit;
