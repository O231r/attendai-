-- 013_gps_accuracy_threshold.sql
-- FR-2.4: raise the GPS accuracy threshold default from 50 m to 300 m for
-- companies that have not configured their own value. Indoor check-ins
-- rely on Wi-Fi/network positioning, which typically reports 100-400 m
-- accuracy, so the 50 m default rejected legitimate on-site check-ins
-- from inside buildings.
-- Idempotent: only fills the setting when it is absent, and preserves
-- any other keys already present in companies.settings. Companies can
-- still override the limit later from Settings (it writes the same key).

update companies
set settings = settings || '{"gps_accuracy_threshold_m": 300}'::jsonb
where not (settings ? 'gps_accuracy_threshold_m');
