-- AttendAI media storage — buckets + access policies.
-- Run after 003_rls.sql.
--
-- Buckets are PUBLIC READ (avatars appear in <img>/next/image on
-- many screens) but write-only to authenticated users, scoped by
-- RLS on storage.objects:
--   - an employee may write ONLY their own avatar folder
--   - a manager may write ONLY their own company's logo folder

begin;

---------------------------------------------------------------------------
-- Buckets (public read, no listing)
---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = excluded.public;

insert into storage.buckets (id, name, public)
values ('company-logos', 'company-logos', true)
on conflict (id) do update set public = excluded.public;

---------------------------------------------------------------------------
-- Policies (drop first so this file can be re-run)
---------------------------------------------------------------------------

-- Supabase already enables this; stating it means the policies
-- below are enforced even on a freshly restored database.
alter table storage.objects enable row level security;

drop policy if exists "avatar_read" on storage.objects;
drop policy if exists "avatar_insert_own" on storage.objects;
drop policy if exists "avatar_update_own" on storage.objects;
drop policy if exists "avatar_delete_own" on storage.objects;

drop policy if exists "logo_read" on storage.objects;
drop policy if exists "logo_insert_manager" on storage.objects;
drop policy if exists "logo_update_manager" on storage.objects;
drop policy if exists "logo_delete_manager" on storage.objects;

-- Public read: served by the CDN, policies only matter for writes,
-- but keeping an explicit policy documents intent.
create policy "avatar_read"
  on storage.objects for select
  to public
  using (bucket_id = 'avatars');

create policy "logo_read"
  on storage.objects for select
  to public
  using (bucket_id = 'company-logos');

-- Path convention: <user_id>/avatar.<ext>
create policy "avatar_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "avatar_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "avatar_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Path convention: <company_id>/logo.<ext>
create policy "logo_insert_manager"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'company-logos'
    and is_manager()
    and (storage.foldername(name))[1] = current_company_id()::text
  );

create policy "logo_update_manager"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'company-logos'
    and is_manager()
    and (storage.foldername(name))[1] = current_company_id()::text
  )
  with check (
    bucket_id = 'company-logos'
    and is_manager()
    and (storage.foldername(name))[1] = current_company_id()::text
  );

create policy "logo_delete_manager"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'company-logos'
    and is_manager()
    and (storage.foldername(name))[1] = current_company_id()::text
  );

commit;