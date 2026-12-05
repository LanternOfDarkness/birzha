-- Щоденний знімок менеджерів на фабриках громадян України (через API, без браузерного скану).
create table public.daily_stats (
  day         date primary key,
  data        jsonb not null,
  created_at  timestamptz not null default now()
);
alter table public.daily_stats enable row level security;
revoke all on public.daily_stats from anon;
create policy "admin all daily" on public.daily_stats
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
