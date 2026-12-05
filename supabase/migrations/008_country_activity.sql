-- Активність громадян: заходили за 72 год; з них працювали / не працювали за 48 год (lastWorkAt з user.getUserLite).
alter table public.country_stats
  add column active_citizens int,
  add column worked_48h int,
  add column idle_48h int;
update public.country_stats set active_citizens = 250, worked_48h = 231, idle_48h = 19 where day = '2026-12-05';
