-- is_admin() переїжджає в схему private, яку API не відкриває (порада радника Supabase).
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;
revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

alter policy "admin all applicants" on public.applicants
  using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "admin all claims" on public.claims
  using ((select private.is_admin())) with check ((select private.is_admin()));
alter policy "admin all stats" on public.weekly_stats
  using ((select private.is_admin())) with check ((select private.is_admin()));

drop function public.is_admin();
