-- AttendAI live dashboard (FR-6.1).
-- Run after 005_biometrics.sql.
--
-- Supabase only streams changes for tables that are members of
-- the `supabase_realtime` publication. Without this the socket
-- connects successfully, the UI says "live", and nothing ever
-- arrives — which looks exactly like "there was no activity".
-- Doing it in a migration rather than a dashboard toggle means
-- it cannot be forgotten on a new project.
--
-- The event payload still passes through RLS on the replica, so a
-- subscriber never sees another company's rows.

begin;

do $$
declare
  t text;
begin
  foreach t in array array[
    'attendance_logs', 'breaks', 'employees', 'leave_requests'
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

-- Touch the tables so a change lands even when the update is a
-- no-op on every column the app reads.
alter table attendance_logs replica identity full;
alter table breaks replica identity full;
alter table employees replica identity full;

commit;