-- AttendAI biometric check-in (FR-2.3).
-- Run after 003_rls.sql. Storage lives in 004_storage.sql.
--
-- WHAT THIS DOES AND DOES NOT STORE
-- A web app cannot read a fingerprint or a face. WebAuthn stores a
-- PUBLIC KEY produced by the phone's secure hardware; the
-- biometric itself never leaves the device and the server only
-- ever learns "the owner of this phone passed the check". That is
-- the intended design, and it is why the private key can never be
-- extracted or replayed.
--
-- Challenges are single-use and expire in two minutes: without
-- that, a captured assertion could be replayed forever.

begin;

---------------------------------------------------------------------------
-- Credentials
---------------------------------------------------------------------------

create table if not exists webauthn_credentials (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete cascade,
  credential_id text not null unique,      -- base64url
  public_key text not null,                -- base64url (COSE)
  counter bigint not null default 0,
  transports text[] not null default '{}',
  device_label text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists webauthn_credentials_employee
  on webauthn_credentials (employee_id);

---------------------------------------------------------------------------
-- Challenges (server only — no policies at all)
---------------------------------------------------------------------------

create table if not exists webauthn_challenges (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id) on delete cascade,
  challenge text not null,
  purpose text not null check (purpose in ('register','verify')),
  expires_at timestamptz not null default (now() + interval '2 minutes'),
  used_at timestamptz,
  -- Required: consume_webauthn_challenge() picks the newest
  -- unconsumed challenge, and without this there is no "newest".
  created_at timestamptz not null default now()
);

create index if not exists webauthn_challenges_lookup
  on webauthn_challenges (employee_id, purpose, expires_at);

---------------------------------------------------------------------------
-- Replay protection
---------------------------------------------------------------------------

-- WebAuthn signatures cover a counter that the authenticator
-- increments every time. A repeated or lower counter means the
-- assertion was copied off a previous response, so refuse it.
create or replace function guard_webauthn_replay()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.counter <= old.counter then
    raise exception 'webauthn_replay' using errcode = 'P0001';
  end if;
  new.last_used_at := now();
  return new;
end;
$$;

drop trigger if exists webauthn_guard_replay on webauthn_credentials;
create trigger webauthn_guard_replay
  before update on webauthn_credentials
  for each row
  when (new.counter is distinct from old.counter)
  execute function guard_webauthn_replay();

-- Challenges are single-use whatever happens: mark, then expire.
create or replace function consume_webauthn_challenge(p_employee uuid, p_purpose text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_challenge text;
begin
  select c.challenge into v_challenge
  from webauthn_challenges c
  where c.employee_id = p_employee
    and c.purpose = p_purpose
    and c.used_at is null
    and c.expires_at > now()
  order by c.created_at desc
  limit 1
  for update;

  if v_challenge is null then
    raise exception 'no_valid_challenge' using errcode = 'P0001';
  end if;

  update webauthn_challenges set used_at = now()
  where challenge = v_challenge;

  return v_challenge;
end;
$$;

---------------------------------------------------------------------------
-- RLS
---------------------------------------------------------------------------

alter table webauthn_credentials enable row level security;
alter table webauthn_challenges enable row level security;

drop policy if exists "webauthn_own_credentials" on webauthn_credentials;
create policy "webauthn_own_credentials"
  on webauthn_credentials for all
  to authenticated
  using (employee_id = auth.uid())
  with check (employee_id = auth.uid());

-- webauthn_challenges gets NO policy: challenges are written and
-- read only by the SECURITY DEFINER functions above, which bypass
-- RLS. An authenticated user must never be able to read or plant
-- one — planting a known challenge would defeat the whole check.

grant select, insert, update, delete
  on webauthn_credentials to authenticated;

-- webauthn_challenges is deliberately NOT granted to
-- `authenticated`. The SECURITY DEFINER functions above are owned
-- by the table owner and so bypass this anyway; leaving the grant
-- off means a compromised session token cannot even attempt to
-- touch a challenge row.

commit;