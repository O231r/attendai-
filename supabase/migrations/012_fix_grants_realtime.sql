-- AttendAI fix-up for projects that were already deployed.
-- Run this ONCE in the Supabase SQL Editor (and any time after
-- re-running 003_rls.sql). It is fully idempotent.
--
-- Why this file exists:
-- 003_rls.sql originally granted SELECT-only on branches,
-- shifts and shift_assignments; the write privileges lived in
-- 011_grants.sql, which was easy to miss when pasting the
-- migrations by hand (and re-running 003 afterwards revokes
-- them again — see the REVOKE at the top of 003). The symptom
-- was a generic "something went wrong" on every manager write:
-- adding a shift, adding a branch, assigning a shift.
-- 003 now grants these itself for fresh installs; this file
-- repairs existing projects.
--
-- It also publishes the remaining live tables so the manager
-- dashboard and attendance screens update themselves when an
-- employee checks in, requests leave, or gets a new shift
-- assignment (006_realtime.sql only published four tables).

begin;

grant update on companies to authenticated;
grant insert, update, delete on branches to authenticated;
grant insert, update, delete on shifts to authenticated;
grant insert, update, delete on shift_assignments to authenticated;
-- Matches the employees_delete_managers policy in 003: the
-- policy existed but the table privilege did not, so a manager
-- session could never delete an employee row.
grant delete on employees to authenticated;

-- Realtime: publish every table the live screens watch.
do $$
declare
  t text;
begin
  foreach t in array array[
    'attendance_logs', 'breaks', 'employees', 'leave_requests',
    'shift_assignments', 'branches', 'shifts'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables pt
      where pt.pubname = 'supabase_realtime'
        and pt.schemaname = 'public'
        and pt.tablename = t
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I', t
      );
    end if;
  end loop;
end $$;

-- Full replica identity so update/delete events carry the row
-- (needed for filters and for detecting removals live).
alter table attendance_logs replica identity full;
alter table breaks replica identity full;
alter table employees replica identity full;
alter table leave_requests replica identity full;
alter table shift_assignments replica identity full;
alter table branches replica identity full;
alter table shifts replica identity full;

commit;
