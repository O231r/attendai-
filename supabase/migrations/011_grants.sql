-- Table privileges the manager screens and the server need.
-- Row access is still limited by the RLS policies in 003_rls.sql.
-- Run after 010. Re-run this if you ever re-run 003.
grant update on companies to authenticated;
grant insert, update, delete on branches to authenticated;
grant insert, update, delete on shifts to authenticated;
grant insert, update, delete on shift_assignments to authenticated;

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
