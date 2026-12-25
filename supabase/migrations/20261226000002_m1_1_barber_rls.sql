-- M1.1 Step 3: RLS (course m1.1-seller-setup) with three tightenings:
--   * barbers insert requires the caller to actually be a shop;
--   * barbers update has a WITH CHECK so a barber can't be re-homed to another shop;
--   * "Become a shop" goes through become_shop(), which only flips customer → shop.

alter table public.platform_settings enable row level security;
alter table public.barbers           enable row level security;
alter table public.services          enable row level security;
alter table public.bookable_slots    enable row level security;
alter table public.barber_photos     enable row level security;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

create or replace function public.is_shop()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'shop');
$$;

-- platform_settings: world-readable config, admin-only write.
create policy "platform_settings_read"  on public.platform_settings for select using (true);
create policy "platform_settings_admin" on public.platform_settings for all
  using (public.is_admin()) with check (public.is_admin());

-- barbers: public read (no sensitive columns); owning shop writes.
create policy "shops_select_public" on public.barbers for select using (true);
create policy "shops_insert_own" on public.barbers for insert
  with check (auth.uid() = shop_id and public.is_shop());
create policy "shops_update_own" on public.barbers for update
  using (auth.uid() = shop_id) with check (auth.uid() = shop_id);
create policy "shops_delete_own" on public.barbers for delete using (auth.uid() = shop_id);

-- services / bookable_slots / barber_photos: public read; only the owning shop writes.
create policy "services_select_public" on public.services for select using (true);
create policy "services_write_own" on public.services for all
  using (exists (select 1 from public.barbers b where b.id = services.barber_id and b.shop_id = auth.uid()))
  with check (exists (select 1 from public.barbers b where b.id = services.barber_id and b.shop_id = auth.uid()));

create policy "slots_select_public" on public.bookable_slots for select using (true);
create policy "slots_write_own" on public.bookable_slots for all
  using (exists (select 1 from public.barbers b where b.id = bookable_slots.barber_id and b.shop_id = auth.uid()))
  with check (exists (select 1 from public.barbers b where b.id = bookable_slots.barber_id and b.shop_id = auth.uid()));

create policy "photos_select_public" on public.barber_photos for select using (true);
create policy "photos_write_own" on public.barber_photos for all
  using (exists (select 1 from public.barbers b where b.id = barber_photos.barber_id and b.shop_id = auth.uid()))
  with check (exists (select 1 from public.barbers b where b.id = barber_photos.barber_id and b.shop_id = auth.uid()));

-- Public browse projection; security_invoker keeps the caller's RLS in force.
create or replace view public.barbers_public with (security_invoker = on) as
  select id, shop_id, name, intro, address, created_at from public.barbers;

-- Bank fields stay on profiles: readable by the shop itself (profiles_select_own) or an admin.
create policy "profiles_select_admin" on public.profiles for select using (public.is_admin());

-- "Become a shop": the browser has no UPDATE grant on profiles.role (M0 hardening),
-- so the upgrade is this one narrow function. It can only turn a customer into a shop.
create or replace function public.become_shop()
returns text language plpgsql security definer set search_path = public as $$
declare new_role text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  update public.profiles set role = 'shop' where id = auth.uid() and role = 'customer';
  select role into new_role from public.profiles where id = auth.uid();
  return new_role;
end;
$$;

-- Table privileges: anon reads public data only; signed-in users write (RLS decides which rows).
revoke all on public.platform_settings, public.barbers, public.services, public.bookable_slots, public.barber_photos from anon, authenticated;
grant select on public.platform_settings, public.barbers, public.services, public.bookable_slots, public.barber_photos, public.barbers_public to anon, authenticated;
grant insert, update, delete on public.barbers, public.services, public.bookable_slots, public.barber_photos to authenticated;
grant insert, update, delete on public.platform_settings to authenticated;  -- still admin-only via RLS

revoke execute on function public.become_shop() from public, anon;
grant execute on function public.become_shop() to authenticated;
-- is_admin()/is_shop() are evaluated inside policies for every caller (anon too), so anon keeps EXECUTE; they only ever return true for the signed-in admin/shop.
grant execute on function public.is_admin(), public.is_shop() to anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.barbers_public from anon, authenticated;
