-- Де учасник зараз менеджер (з тижневого скану фабрик українців).
-- Власник і назва фабрики видно в грі всім, тож вони публічні; ставка й виробіток — лише для адміна.
alter table public.applicants
  add column mgr_owner_id     text,
  add column mgr_owner_name   text,
  add column mgr_factory      text,
  add column mgr_prod         int,
  add column mgr_value        int,
  add column mgr_pay_per_hour numeric,
  add column mgr_seen         date;

grant select (mgr_owner_id, mgr_owner_name, mgr_factory, mgr_seen) on public.applicants to anon;
