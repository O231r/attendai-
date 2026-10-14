-- Reference data for LOCAL development (supabase db reset).
-- Run as the postgres/service-role user.
--
-- Note: employees sign up themselves — the handle_new_user()
-- trigger creates their rows. This seed only creates
-- reference data (shifts + a sample company for testing).

begin;

-- Sample company for local testing
insert into companies (name, name_ar, cr_number, timezone, settings)
values (
  'Local Dev Company',
  'شركة التطوير المحلية',
  '0000-DEV',
  'Asia/Riyadh',
  '{"gps_accuracy_threshold_m": 50}'
)
on conflict do nothing;

-- Default shifts
insert into shifts (company_id, name, start_time, end_time, grace_minutes, crosses_midnight)
select id, 'Standard (08:00–17:00)', '08:00:00', '17:00:00', 15, false
from companies where cr_number = '0000-DEV'
on conflict do nothing;

insert into shifts (company_id, name, start_time, end_time, grace_minutes, crosses_midnight)
select id, 'Night Shift (22:00–06:00)', '22:00:00', '06:00:00', 10, true
from companies where cr_number = '0000-DEV'
on conflict do nothing;

-- Sample branches (Riyadh)
insert into branches (company_id, name, lat, lng, radius_m)
select id, 'Head Office — Riyadh', 24.7136, 46.6753, 150
from companies where cr_number = '0000-DEV'
on conflict do nothing;

insert into branches (company_id, name, lat, lng, radius_m)
select id, 'KAFD Branch', 24.7050, 46.7300, 120
from companies where cr_number = '0000-DEV'
on conflict do nothing;

commit;
