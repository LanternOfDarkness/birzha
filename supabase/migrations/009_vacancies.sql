-- Відкриті вакансії менеджерів на фабриках громадян України (managerOffer.getByCompanyId, дозвіл ldy 2026-12-05).
-- Список повністю замінює scripts/birzha_daily.py; читають усі.
create table public.vacancies (
  company_id     text primary key,
  owner_id       text not null,
  owner_name     text,
  owner_active   boolean not null default true,
  factory        text,
  item_code      text,
  rate_mgmt      numeric(8,4) not null,
  max_wage       numeric(8,4) not null,
  min_mgmt       int,
  ua_only        boolean not null default false,
  posted_at      timestamptz,
  seen           date not null
);
alter table public.vacancies enable row level security;
revoke all on public.vacancies from anon, authenticated;
grant select on public.vacancies to anon, authenticated;
create policy "public read vacancies" on public.vacancies for select to anon, authenticated using (true);

-- Ринкова ставка менеджера (managerOffer.getWageStats) і кількість вакансій у знімку по країні.
alter table public.country_stats
  add column vacancies int,
  add column wage_min numeric(8,4),
  add column wage_avg numeric(8,4),
  add column wage_max numeric(8,4),
  add column wage_top numeric(8,4);
