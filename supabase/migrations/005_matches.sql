-- Підбір тижня: пари «учасник → фабрика» за сканом.
-- Публіка бачить, хто куди запропонований; ставку, Prod і виграш — лише адмін.
create table public.matches (
  week_start     date not null,
  game_user_id   text not null references public.applicants (game_user_id) on delete cascade,
  owner_id       text not null,
  owner_name     text not null,
  factory        text not null,
  prod           int  not null,
  mgr_value      int  not null,   -- Management, з яким рахували (боєць: щонайменше 3)
  gain_per_day   numeric not null,
  rate_per_hour  numeric not null, -- пропозиція ставки для командування
  status         text not null default 'proposed'
                 check (status in ('proposed', 'done', 'declined')),
  created_at     timestamptz not null default now(),
  primary key (week_start, game_user_id)
);

alter table public.matches enable row level security;

revoke all on public.matches from anon;
grant select (week_start, game_user_id, owner_id, owner_name, factory, status) on public.matches to anon;
create policy "public reads matches" on public.matches for select to anon using (true);

create policy "admin all matches" on public.matches
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
