-- Security Advisor follow-up: is_admin()/is_shop() are policy helpers, not API endpoints.
-- Move them into a non-exposed `private` schema so PostgREST can't call them as RPCs,
-- then point the policies at the private copies and drop the public ones.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;
create or replace function private.is_shop()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'shop');
$$;
revoke all on function private.is_admin(), private.is_shop() from public;
grant execute on function private.is_admin(), private.is_shop() to anon, authenticated;

alter policy "platform_settings_admin" on public.platform_settings
  using (private.is_admin()) with check (private.is_admin());
alter policy "shops_insert_own" on public.barbers
  with check (auth.uid() = shop_id and private.is_shop());
alter policy "profiles_select_admin" on public.profiles
  using (private.is_admin());

drop function public.is_admin();
drop function public.is_shop();
