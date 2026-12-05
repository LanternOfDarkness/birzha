-- Публічний знімок «Україна зараз»: лише цифри по країні, без даних учасників.
-- Пише scripts/birzha_daily.py (ключ secret), читають усі.
create table public.country_stats (
  day                 date primary key,
  citizens            int  not null,
  companies           int  not null,
  managed             int  not null,
  managed_ua          int  not null,
  managed_foreign     int  not null,
  inactive_managers   int  not null,
  pay_ua_per_day      numeric(10,1) not null,
  pay_foreign_per_day numeric(10,1) not null,
  created_at          timestamptz not null default now()
);
alter table public.country_stats enable row level security;
revoke all on public.country_stats from anon, authenticated;
grant select on public.country_stats to anon, authenticated;
create policy "public read country" on public.country_stats for select to anon, authenticated using (true);

-- Перший знімок 05.12 з daily_stats.
insert into public.country_stats (day, citizens, companies, managed, managed_ua, managed_foreign,
                                  inactive_managers, pay_ua_per_day, pay_foreign_per_day)
select day, (data->>'citizens')::int, (data->>'companies')::int, (data->>'managed')::int,
       (data->>'managed_ua')::int, (data->>'managed_foreign')::int, (data->>'inactive_managers')::int,
       (data->>'pay_ua_per_day')::numeric, (data->>'pay_foreign_per_day')::numeric
from public.daily_stats;
