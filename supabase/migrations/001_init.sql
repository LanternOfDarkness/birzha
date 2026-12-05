-- Національна біржа праці: базові таблиці.
-- Публіка читає лише підтверджених гравців і лише безпечні колонки.
-- Пише в таблиці тільки серверна функція (service role) і адмін.

-- Підтверджені гравці (потрапляють сюди лише після донату).
create table public.applicants (
  game_user_id   text primary key check (game_user_id ~ '^[0-9a-f]{24}$'),
  username       text not null,
  avatar_url     text,
  level          int  not null,
  country_id     text not null,
  management     int,
  player_type    text check (player_type in ('eco', 'war', 'mixed')),
  role           text not null check (role in ('manager', 'owner')),
  min_rate       numeric check (min_rate >= 0),
  telegram       text check (char_length(telegram) <= 64),
  status         text not null default 'verified'
                 check (status in ('verified', 'placed', 'inactive')),
  verified_at    timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  refreshed_at   timestamptz not null default now()
);

-- Заявки, що чекають донату. Кожна має свою суму; яку суму гравець задонатив,
-- та заявка і перемагає, тож чужа заявка на той самий профіль нічого не зіпсує.
create table public.claims (
  id             uuid primary key default gen_random_uuid(),
  game_user_id   text not null check (game_user_id ~ '^[0-9a-f]{24}$'),
  amount         numeric(4, 3) not null check (amount between 0.1 and 0.2),
  role           text not null check (role in ('manager', 'owner')),
  min_rate       numeric check (min_rate >= 0),
  telegram       text check (char_length(telegram) <= 64),
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null default now() + interval '24 hours',
  unique (game_user_id, amount)
);
create index claims_user_idx on public.claims (game_user_id);

-- Тижневі знімки статистики (лише для адміна).
create table public.weekly_stats (
  week_start     date primary key,
  data           jsonb not null,
  created_at     timestamptz not null default now()
);

-- Адміни сайту (user id із Supabase Auth).
create table public.admins (
  user_id        uuid primary key references auth.users (id) on delete cascade
);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

alter table public.applicants   enable row level security;
alter table public.claims       enable row level security;
alter table public.weekly_stats enable row level security;
alter table public.admins       enable row level security;

-- Публіка: лише підтверджені, лише безпечні колонки (без telegram і ставки).
revoke all on public.applicants from anon;
grant select (game_user_id, username, avatar_url, level, management, player_type,
              role, status, verified_at)
  on public.applicants to anon;
create policy "public reads verified" on public.applicants
  for select to anon using (status in ('verified', 'placed'));

-- Заявки й статистику публіка не бачить зовсім.
revoke all on public.claims, public.weekly_stats, public.admins from anon;

-- Адмін: усе.
create policy "admin all applicants" on public.applicants
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin all claims" on public.claims
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin all stats" on public.weekly_stats
  for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admin sees self" on public.admins
  for select to authenticated using (user_id = (select auth.uid()));
