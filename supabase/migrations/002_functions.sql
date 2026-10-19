-- AttendAI database logic — ATTENDAI_SPEC.md Section 4.1.
-- Helpers, the new-user trigger, and the check-in /
-- break / leave RPCs. All business rules live HERE,
-- never in the client (Spec Section 3 rules).

begin;

---------------------------------------------------------------------------
-- RLS helper functions (security definer, locked search_path)
---------------------------------------------------------------------------

-- Both helpers are `language sql` (a plain SELECT body is only
-- valid in SQL, not plpgsql) and `security definer` so they can
-- read `employees` without recursing through the RLS policies
-- that themselves call them.

create or replace function current_company_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select e.company_id
  from employees e
  where e.id = auth.uid()
$$;

create or replace function is_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from employees
    where id = auth.uid()
      and role in ('owner', 'manager')
  )
$$;

---------------------------------------------------------------------------
-- Haversine distance in meters (server-side geofence math)
---------------------------------------------------------------------------

create or replace function haversine_m(
  lat1 double precision,
  lng1 double precision,
  lat2 double precision,
  lng2 double precision
)
returns double precision
language sql
immutable
as $$
  select 2 * 6371000 * asin(sqrt(
    sin(radians(lat2 - lat1) / 2) ^ 2 +
    cos(radians(lat1)) * cos(radians(lat2)) *
    sin(radians(lng2 - lng1) / 2) ^ 2
  ));
$$;

---------------------------------------------------------------------------
-- handle_new_user(): auto-provision the employees row.
-- First owner signup creates the company (FR-1.3).
-- Invited employees attach via user_metadata.company_id (FR-1.4).
-- NEVER lets signup fail (Section 8, bug #4): errors are
-- logged to audit_log and the user is still returned.
---------------------------------------------------------------------------

create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_company_id uuid := null;
  v_meta_company_id uuid := null;
  v_role text;
begin
  v_role := coalesce(
    nullif(new.raw_user_meta_data ->> 'role', ''),
    'employee'
  );

  -- Invited users carry the company id in metadata.
  -- Guard the cast so a bad value can never break signup.
  begin
    v_meta_company_id := nullif(
      new.raw_user_meta_data ->> 'company_id', ''
    )::uuid;
  exception when others then
    v_meta_company_id := null;
  end;

  if v_meta_company_id is not null then
    select id into v_company_id
    from companies
    where id = v_meta_company_id;
  end if;

  -- First owner signup: create their company.
  if v_company_id is null then
    insert into companies (name, name_ar, cr_number)
    values (
      coalesce(
        nullif(new.raw_user_meta_data ->> 'company_name', ''),
        split_part(coalesce(new.email, 'company'), '@', 1)
      ),
      nullif(new.raw_user_meta_data ->> 'company_name_ar', ''),
      nullif(new.raw_user_meta_data ->> 'cr_number', '')
    )
    returning id into v_company_id;
    v_role := 'owner';
  else
    -- Joining an existing company via invite: the role in
    -- user_metadata is ATTACKER-CONTROLLED, so it must never be
    -- trusted here — otherwise anyone could sign up with
    -- company_id + role=owner and hijack a tenant. Invited users
    -- always start as 'employee'; a manager promotes them later.
    v_role := 'employee';
  end if;

  insert into employees (
    id, company_id, full_name, full_name_ar, email, phone,
    role, department, position
  ) values (
    new.id,
    v_company_id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), new.email),
    nullif(new.raw_user_meta_data ->> 'full_name_ar', ''),
    new.email,
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    v_role,
    nullif(new.raw_user_meta_data ->> 'department', ''),
    nullif(new.raw_user_meta_data ->> 'position', '')
  );

  return new;

exception when others then
  -- Signup must never fail because of this trigger (bug #4).
  insert into audit_log (company_id, actor_id, action, entity, entity_id, meta)
  values (
    v_company_id,
    new.id,
    'handle_new_user_failed',
    'employees',
    new.id,
    jsonb_build_object('error', sqlerrm)
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function handle_new_user();

---------------------------------------------------------------------------
-- check_in(): geo-fenced check-in (FR-2.2–2.6).
-- The server computes distance (Haversine), validates the
-- geofence + GPS accuracy, enforces one check-in per day,
-- detects lateness, and stamps with the SERVER clock.
---------------------------------------------------------------------------

create or replace function check_in(
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m numeric,
  p_method text,
  p_branch_id uuid default null
)
returns attendance_logs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_emp employees%rowtype;
  v_company companies%rowtype;
  v_branch branches%rowtype;
  v_shift shifts%rowtype;
  v_assignment shift_assignments%rowtype;
  v_distance_m numeric;
  v_accuracy_threshold numeric;
  v_now timestamptz := now();
  v_work_date date;
  v_log attendance_logs;
  v_existing attendance_logs;
  v_late_minutes int := 0;
  v_checkin_local time;
  v_last_log attendance_logs;
  v_jump_km double precision;
  v_notes text := null;
begin
  -- NOTE on null checks: in PL/pgSQL `rowvar IS NULL` is true only when
  -- EVERY column is null, so `rowvar IS NOT NULL` is false for any row
  -- containing a single null column (check_out_at always is). Row
  -- existence is therefore tested on a NOT NULL key column (.id).
  select * into v_emp from employees where id = auth.uid();
  if v_emp.id is null then
    raise exception 'profile_missing' using errcode = 'P0001';
  end if;

  -- FR-2.5: accuracy = 0 is a spoofed reading
  if p_accuracy_m is null or p_accuracy_m = 0 then
    raise exception 'gps_accuracy_invalid' using errcode = 'P0001';
  end if;

  -- FR-2.5: 0,0 coordinates are a mock-location hallmark
  if p_lat = 0 and p_lng = 0 then
    raise exception 'gps_accuracy_invalid' using errcode = 'P0001';
  end if;

  select * into v_company from companies where id = v_emp.company_id;
  if v_company.id is null then
    raise exception 'company_missing' using errcode = 'P0001';
  end if;

  -- FR-2.4: configurable accuracy threshold (default 50 m)
  v_accuracy_threshold := coalesce(
    (v_company.settings ->> 'gps_accuracy_threshold_m')::numeric,
    50
  );
  if p_accuracy_m > v_accuracy_threshold then
    raise exception 'gps_accuracy_poor' using errcode = 'P0001';
  end if;

  -- Work date in the COMPANY timezone. Computed up front so every
  -- lookup below uses the same day — `current_date` would use the
  -- database (UTC) timezone and drift after midnight in Riyadh.
  v_work_date := (v_now at time zone coalesce(v_company.timezone, 'Asia/Riyadh'))::date;

  -- Resolve branch: explicit > today's assignment > first company branch
  if p_branch_id is not null then
    select * into v_branch
    from branches
    where id = p_branch_id and company_id = v_emp.company_id;
  end if;
  if v_branch.id is null then
    select * into v_assignment
    from shift_assignments
    where employee_id = v_emp.id and work_date = v_work_date
    limit 1;
    if v_assignment.id is not null and v_assignment.branch_id is not null then
      select * into v_branch from branches where id = v_assignment.branch_id;
    end if;
  end if;
  if v_branch.id is null then
    select * into v_branch
    from branches
    where company_id = v_emp.company_id
    order by created_at
    limit 1;
  end if;
  if v_branch.id is null then
    raise exception 'branch_missing' using errcode = 'P0001';
  end if;

  -- FR-2.4: server-side Haversine distance
  v_distance_m := haversine_m(p_lat, p_lng, v_branch.lat, v_branch.lng);

  -- FR-2.2 AC: outside the geofence fails SERVER-SIDE,
  -- even if the client was tampered with
  if v_distance_m > v_branch.radius_m then
    raise exception 'outside_geofence' using errcode = 'P0001';
  end if;

  -- FR-2.4: one check-in per day
  select * into v_existing
  from attendance_logs
  where employee_id = v_emp.id and work_date = v_work_date;
  if v_existing.id is not null and v_existing.check_in_at is not null then
    raise exception 'already_checked_in' using errcode = 'P0001';
  end if;

  -- FR-2.5: impossible jump (>1000 km in <6h vs the last log)
  select * into v_last_log
  from attendance_logs
  where employee_id = v_emp.id and lat is not null and lng is not null
  order by work_date desc, check_in_at desc
  limit 1;
  if v_last_log.id is not null then
    v_jump_km := haversine_m(
      p_lat, p_lng, v_last_log.lat, v_last_log.lng
    ) / 1000.0;
    if v_jump_km > 1000 and
       extract(epoch from (v_now - coalesce(v_last_log.check_in_at, v_now))) / 3600.0 < 6 then
      v_notes := 'suspected_mock_location';
    end if;
  end if;

  -- Shift + late detection (FR-2.6)
  if v_assignment.id is null then
    select * into v_assignment
    from shift_assignments
    where employee_id = v_emp.id and work_date = v_work_date
    limit 1;
  end if;
  if v_assignment.id is not null then
    select * into v_shift from shifts where id = v_assignment.shift_id;
  else
    select * into v_shift
    from shifts
    where company_id = v_emp.company_id
    order by created_at
    limit 1;
  end if;

  if v_shift.id is not null then
    v_checkin_local := (v_now at time zone coalesce(v_company.timezone, 'Asia/Riyadh'))::time;
    if v_checkin_local > (v_shift.start_time + make_interval(mins => v_shift.grace_minutes)) then
      v_late_minutes := ceil(
        extract(
          epoch from (
            v_checkin_local - v_shift.start_time - make_interval(mins => v_shift.grace_minutes)
          )
        ) / 60
      )::int;
    end if;
  end if;

  insert into attendance_logs (
    company_id, employee_id, work_date, check_in_at, method,
    lat, lng, accuracy_m, distance_m, status, late_minutes, notes
  ) values (
    v_emp.company_id, v_emp.id, v_work_date, v_now, p_method,
    p_lat, p_lng, p_accuracy_m, round(v_distance_m::numeric, 0),
    case when v_late_minutes > 0 then 'late' else 'present' end,
    v_late_minutes, v_notes
  )
  returning * into v_log;

  return v_log;
end;
$$;

---------------------------------------------------------------------------
-- check_out(): geo-fenced check-out; worked minutes exclude
-- break time (FR-3.3), capped break deduction at 60 minutes.
---------------------------------------------------------------------------

create or replace function check_out(
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m numeric,
  p_method text,
  p_branch_id uuid default null
)
returns attendance_logs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_emp employees%rowtype;
  v_company companies%rowtype;
  v_branch branches%rowtype;
  v_log attendance_logs;
  v_distance_m numeric;
  v_accuracy_threshold numeric;
  v_now timestamptz := now();
  v_work_date date;
  v_break_minutes int := 0;
  v_worked int;
begin
  -- NOTE on null checks: in PL/pgSQL `rowvar IS NULL` is true only when
  -- EVERY column is null, so `rowvar IS NOT NULL` is false for any row
  -- containing a single null column (check_out_at always is). Row
  -- existence is therefore tested on a NOT NULL key column (.id).
  select * into v_emp from employees where id = auth.uid();
  if v_emp.id is null then
    raise exception 'profile_missing' using errcode = 'P0001';
  end if;

  if p_accuracy_m is null or p_accuracy_m = 0 then
    raise exception 'gps_accuracy_invalid' using errcode = 'P0001';
  end if;

  select * into v_company from companies where id = v_emp.company_id;
  if v_company.id is null then
    raise exception 'company_missing' using errcode = 'P0001';
  end if;

  v_accuracy_threshold := coalesce(
    (v_company.settings ->> 'gps_accuracy_threshold_m')::numeric,
    50
  );
  if p_accuracy_m > v_accuracy_threshold then
    raise exception 'gps_accuracy_poor' using errcode = 'P0001';
  end if;

  v_work_date := (v_now at time zone coalesce(v_company.timezone, 'Asia/Riyadh'))::date;

  select * into v_log
  from attendance_logs
  where employee_id = v_emp.id and work_date = v_work_date;

  if v_log.id is null then
    raise exception 'not_checked_in' using errcode = 'P0001';
  end if;
  if v_log.check_in_at is null then
    raise exception 'not_checked_in' using errcode = 'P0001';
  end if;
  if v_log.check_out_at is not null then
    raise exception 'already_checked_out' using errcode = 'P0001';
  end if;

  -- Resolve branch for the geofence check
  if p_branch_id is not null then
    select * into v_branch
    from branches
    where id = p_branch_id and company_id = v_emp.company_id;
  else
    select * into v_branch
    from branches
    where company_id = v_emp.company_id
    order by created_at
    limit 1;
  end if;

  if v_branch.id is not null then
    v_distance_m := haversine_m(p_lat, p_lng, v_branch.lat, v_branch.lng);
    if v_distance_m > v_branch.radius_m then
      raise exception 'outside_geofence' using errcode = 'P0001';
    end if;
  end if;

  -- FR-3.3: break time excluded from worked minutes (capped at 60).
  -- Wrapped in a scalar subquery + coalesce: a plain SELECT INTO
  -- returns NO ROWS when the employee never took a break, which
  -- would set v_break_minutes to NULL and poison worked_minutes.
  select coalesce(
    (
      select least(
        extract(epoch from (coalesce(b.ended_at, v_now) - b.started_at)) / 60.0,
        60
      )
      from breaks b
      where b.employee_id = v_emp.id
        and b.work_date = v_work_date
    ),
    0
  )::int into v_break_minutes;

  v_worked := greatest(
    0,
    round(extract(epoch from (v_now - v_log.check_in_at)) / 60.0)::int - v_break_minutes
  );

  update attendance_logs
  set check_out_at = v_now,
      method = coalesce(p_method, method),
      worked_minutes = v_worked
  where id = v_log.id
  returning * into v_log;

  return v_log;
end;
$$;

---------------------------------------------------------------------------
-- start_break(): one break per day (FR-3.1), requires
-- a check-in today.
---------------------------------------------------------------------------

create or replace function start_break()
returns breaks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_emp employees%rowtype;
  v_company companies%rowtype;
  v_log attendance_logs;
  v_work_date date;
  v_existing breaks;
  v_row breaks;
begin
  -- NOTE on null checks: in PL/pgSQL `rowvar IS NULL` is true only when
  -- EVERY column is null, so `rowvar IS NOT NULL` is false for any row
  -- containing a single null column (check_out_at always is). Row
  -- existence is therefore tested on a NOT NULL key column (.id).
  select * into v_emp from employees where id = auth.uid();
  if v_emp.id is null then
    raise exception 'profile_missing' using errcode = 'P0001';
  end if;

  select * into v_company from companies where id = v_emp.company_id;
  if v_company.id is null then
    raise exception 'company_missing' using errcode = 'P0001';
  end if;

  v_work_date := (now() at time zone coalesce(v_company.timezone, 'Asia/Riyadh'))::date;

  -- Must be checked in today
  select * into v_log
  from attendance_logs
  where employee_id = v_emp.id and work_date = v_work_date;
  if v_log.id is null or v_log.check_in_at is null or v_log.check_out_at is not null then
    raise exception 'not_checked_in' using errcode = 'P0001';
  end if;

  -- FR-3.1: one break per day
  select * into v_existing
  from breaks
  where employee_id = v_emp.id and work_date = v_work_date;
  if v_existing.id is not null then
    raise exception 'break_exists' using errcode = 'P0001';
  end if;

  insert into breaks (company_id, employee_id, work_date, started_at)
  values (v_emp.company_id, v_emp.id, v_work_date, now())
  returning * into v_row;

  return v_row;
end;
$$;

---------------------------------------------------------------------------
-- end_break(): closes today's open break. Over-60-minute
-- breaks are derived by the dashboard (FR-3.2) from
-- started_at/ended_at — excess minutes are visible to
-- the manager.
---------------------------------------------------------------------------

create or replace function end_break()
returns breaks
language plpgsql
security definer
set search_path = public
as $$
declare
  v_emp employees%rowtype;
  v_company companies%rowtype;
  v_work_date date;
  v_open breaks;
  v_row breaks;
begin
  -- NOTE on null checks: in PL/pgSQL `rowvar IS NULL` is true only when
  -- EVERY column is null, so `rowvar IS NOT NULL` is false for any row
  -- containing a single null column (check_out_at always is). Row
  -- existence is therefore tested on a NOT NULL key column (.id).
  select * into v_emp from employees where id = auth.uid();
  if v_emp.id is null then
    raise exception 'profile_missing' using errcode = 'P0001';
  end if;

  select * into v_company from companies where id = v_emp.company_id;
  if v_company.id is null then
    raise exception 'company_missing' using errcode = 'P0001';
  end if;

  v_work_date := (now() at time zone coalesce(v_company.timezone, 'Asia/Riyadh'))::date;

  select * into v_open
  from breaks
  where employee_id = v_emp.id
    and work_date = v_work_date
    and ended_at is null;

  if v_open.id is null then
    raise exception 'no_open_break' using errcode = 'P0001';
  end if;

  update breaks
  set ended_at = now()
  where id = v_open.id
  returning * into v_row;

  return v_row;
end;
$$;

---------------------------------------------------------------------------
-- decide_leave(): manager-only decision with ATOMIC balance
-- deduction (FR-5.2). Rejects when the annual-leave balance
-- is insufficient.
---------------------------------------------------------------------------

create or replace function decide_leave(
  p_id uuid,
  p_approve boolean,
  p_note text default null
)
returns leave_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller employees%rowtype;
  v_leave leave_requests;
  v_emp employees%rowtype;
  v_company_id uuid;
begin
  select * into v_caller from employees where id = auth.uid();
  if v_caller.id is null then
    raise exception 'profile_missing' using errcode = 'P0001';
  end if;
  if v_caller.role not in ('owner', 'manager') then
    raise exception 'not_manager' using errcode = 'P0001';
  end if;

  -- Lock both rows so the balance deduction is atomic
  select * into v_leave
  from leave_requests
  where id = p_id
  for update;

  if v_leave.id is null then
    raise exception 'leave_not_pending' using errcode = 'P0001';
  end if;
  if v_leave.status <> 'pending' then
    raise exception 'leave_not_pending' using errcode = 'P0001';
  end if;

  -- The request must belong to the caller's company
  v_company_id := v_caller.company_id;
  if v_leave.company_id <> v_company_id then
    raise exception 'not_manager' using errcode = 'P0001';
  end if;

  select * into v_emp
  from employees
  where id = v_leave.employee_id
  for update;

  if p_approve and v_leave.type = 'annual' then
    if coalesce(v_emp.leave_balance, 0) < v_leave.days then
      raise exception 'insufficient_balance' using errcode = 'P0001';
    end if;
    update employees
    set leave_balance = leave_balance - v_leave.days
    where id = v_emp.id;
  end if;

  update leave_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      decided_by = auth.uid(),
      decided_at = now(),
      decision_note = p_note
  where id = v_leave.id
  returning * into v_leave;

  -- In-app notification for the employee (Phase 5 adds WhatsApp)
  insert into notifications (company_id, employee_id, channel, title, body, sent_at)
  values (
    v_company_id,
    v_emp.id,
    'in_app',
    case when p_approve then 'Leave approved' else 'Leave rejected' end,
    coalesce(p_note, ''),
    now()
  );

  return v_leave;
end;
$$;

---------------------------------------------------------------------------
-- Privilege guards.
--
-- The anon key ships in the browser bundle, so clients can hit the
-- REST API directly and bypass our server actions. RLS says WHO may
-- write a row; these triggers say WHICH columns a row may carry.
---------------------------------------------------------------------------

-- 1. Employees may edit their own profile but must not touch
--    privileges or money: a self-service UPDATE policy alone would
--    let anyone set their own role='owner' or top up their balance.
create or replace function guard_employee_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_role text;
  v_self       boolean := auth.uid() = old.id;
begin
  if new.role            is distinct from old.role
     or new.company_id        is distinct from old.company_id
     or new.status            is distinct from old.status
     or new.manager_id        is distinct from old.manager_id
     or new.leave_balance     is distinct from old.leave_balance
     or new.base_salary       is distinct from old.base_salary
     or new.housing_allowance is distinct from old.housing_allowance
     or new.transport_allowance is distinct from old.transport_allowance
     or new.other_allowance   is distinct from old.other_allowance
  then
    if not is_manager() then
      raise exception 'forbidden_field_change' using errcode = 'P0001';
    end if;

    select role into v_actor_role
    from employees where id = auth.uid();

    -- Only the owner may hand out the owner role. Without this a
    -- manager could promote themselves — is_manager() already
    -- returns true for role='manager', so the check above does not
    -- stop it — and then own the company outright.
    if new.role = 'owner' and v_actor_role is distinct from 'owner' then
      raise exception 'forbidden_field_change' using errcode = 'P0001';
    end if;

    -- Nor may a manager edit an owner's privileged fields: that
    -- would let a manager terminate or demote the owner.
    if v_actor_role = 'manager' and old.role = 'owner' then
      raise exception 'forbidden_field_change' using errcode = 'P0001';
    end if;

    -- No self-benefit: a manager may not raise their own balance or
    -- their own salary. Granting leave goes through decide_leave(),
    -- which checks the balance.
    if v_self and (
         new.leave_balance     is distinct from old.leave_balance
      or new.base_salary       is distinct from old.base_salary
      or new.housing_allowance is distinct from old.housing_allowance
      or new.transport_allowance is distinct from old.transport_allowance
      or new.other_allowance   is distinct from old.other_allowance
    ) then
      raise exception 'forbidden_field_change' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists employees_guard_update on employees;
create trigger employees_guard_update
  before update on employees
  for each row
  execute function guard_employee_update();

-- 2. A new leave request is ALWAYS pending. Approvals happen only
--    through decide_leave(), which deducts the balance atomically.
create or replace function guard_leave_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.status      := 'pending';
  new.decided_by  := null;
  new.decided_at  := null;
  new.decision_note := null;
  new.company_id  := current_company_id();
  return new;
end;
$$;

drop trigger if exists leaves_guard_insert on leave_requests;
create trigger leaves_guard_insert
  before insert on leave_requests
  for each row
  execute function guard_leave_insert();

commit;
