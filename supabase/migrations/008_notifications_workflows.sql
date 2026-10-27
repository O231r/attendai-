-- AttendAI Phase 3/5 extensions.
-- Run after 007_payroll.sql.
--
-- 1. Notification delivery metadata (dedupe keys prevent cron spam).
-- 2. WhatsApp opt-out per employee.
-- 3. RLS update policy so a recipient can mark their own messages read.
-- 4. Server-side guards for overlapping leave and leave/shift conflicts.

begin;

---------------------------------------------------------------------------
-- Notification columns
---------------------------------------------------------------------------
alter table notifications
  add column if not exists kind text,
  add column if not exists dedupe_key text,
  add column if not exists delivery_error text;

-- One row per event/recipient/threshold. The service appends the
-- recipient id before writing, so a manager and an employee can both
-- receive the same event without colliding.
create unique index if not exists notifications_dedupe_key_uidx
  on notifications (dedupe_key)
  where dedupe_key is not null;

---------------------------------------------------------------------------
-- WhatsApp preference
---------------------------------------------------------------------------
alter table employees
  add column if not exists whatsapp_opt_out boolean not null default false;

---------------------------------------------------------------------------
-- Mark-read access
--
-- SELECT already worked; without an UPDATE policy the notification
-- center could show rows but never mark one read. The policy is
-- intentionally narrow: a person may update their own rows, and a
-- manager may update rows addressed to people in their company.
---------------------------------------------------------------------------
grant update (read_at) on notifications to authenticated;

drop policy if exists "notifications_mark_read" on notifications;
create policy "notifications_mark_read"
  on notifications for update
  to authenticated
  using (
    employee_id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  )
  with check (
    employee_id = auth.uid()
    or (company_id = current_company_id() and is_manager())
  );

---------------------------------------------------------------------------
-- Leave overlap guard (FR-5.4)
--
-- The browser can show a friendly message, but the anon key is
-- public; an overlapping pending/approved request must also be
-- impossible through the REST API.
---------------------------------------------------------------------------
create or replace function guard_leave_overlap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1
    from leave_requests
    where employee_id = new.employee_id
      and id <> coalesce(new.id, gen_random_uuid())
      and status in ('pending', 'approved')
      and start_date <= new.end_date
      and end_date >= new.start_date
  ) then
    raise exception 'leave_overlap' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists leaves_guard_overlap on leave_requests;
create trigger leaves_guard_overlap
  before insert on leave_requests
  for each row
  execute function guard_leave_overlap();

---------------------------------------------------------------------------
-- Shift assignment guard (FR-4.3)
--
-- The unique (employee_id, work_date) constraint already stops a
-- double assignment. This adds the other conflict the planner warns
-- about: assigning someone who is on approved leave that day, or
-- mixing tenants by sending an employee/shift from another company.
---------------------------------------------------------------------------
create or replace function guard_shift_assignment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_employee_company uuid;
  v_shift_company uuid;
begin
  select company_id into v_employee_company
  from employees where id = new.employee_id;

  select company_id into v_shift_company
  from shifts where id = new.shift_id;

  if v_employee_company is null or v_employee_company <> new.company_id then
    raise exception 'employee_company_mismatch' using errcode = 'P0001';
  end if;
  if v_shift_company is null or v_shift_company <> new.company_id then
    raise exception 'shift_company_mismatch' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from leave_requests
    where employee_id = new.employee_id
      and status = 'approved'
      and start_date <= new.work_date
      and end_date >= new.work_date
  ) then
    raise exception 'shift_leave_overlap' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists assignments_guard_conflicts on shift_assignments;
create trigger assignments_guard_conflicts
  before insert or update on shift_assignments
  for each row
  execute function guard_shift_assignment();

commit;
