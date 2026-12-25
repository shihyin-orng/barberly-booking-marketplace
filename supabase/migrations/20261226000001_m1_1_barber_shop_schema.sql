-- M1.1 Step 2: shop-side schema (course m1.1-seller-setup), plus M0 carry-over fixes.

-- ── M0 fix: sign-up may only ever create 'customer' or 'shop'. The M0 trigger copied
--    raw_user_meta_data.role verbatim, so a hand-crafted signUp({ data: { role: 'admin' } })
--    would have produced an admin. Admin is only ever promoted by a one-off migration. ──
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, role)
  values (
    new.id,
    new.email,
    case when new.raw_user_meta_data->>'role' = 'shop' then 'shop' else 'customer' end
  );
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from anon, authenticated, public;

-- ── platform_settings: exactly one row of platform-wide config. ──
create table if not exists public.platform_settings (
  id                   boolean primary key default true check (id),
  currency             text not null default 'twd',
  currency_minor_units integer not null default 0,   -- display decimals only, not Stripe's exponent
  slot_minutes         integer not null default 30 check (slot_minutes > 0),
  updated_at           timestamptz not null default now()
);
insert into public.platform_settings (id) values (true) on conflict (id) do nothing;

-- ── barbers: one shop runs MANY barbers (shop_id is not unique). No bank columns. ──
create table if not exists public.barbers (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.profiles(id) on delete cascade,
  name       text not null check (length(btrim(name)) > 0),
  intro      text,
  address    text,
  created_at timestamptz not null default now()
);
create index if not exists idx_barbers_shop on public.barbers(shop_id);

-- ── services: a barber's bookable menu. price = whole units of platform_settings.currency. ──
create table if not exists public.services (
  id             uuid primary key default gen_random_uuid(),
  barber_id      uuid not null references public.barbers(id) on delete cascade,
  name           text not null check (length(btrim(name)) > 0),
  category       text not null check (category in ('cut','color','perm','beard')),
  price          integer not null check (price >= 0),
  required_slots integer not null check (required_slots >= 1),
  created_at     timestamptz not null default now()
);

-- ── bookable_slots: published time windows; no status column (availability is derived later). ──
create table if not exists public.bookable_slots (
  id         uuid primary key default gen_random_uuid(),
  barber_id  uuid not null references public.barbers(id) on delete cascade,
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (barber_id, starts_at)
);

-- ── barber_photos: portfolio metadata; files live in the 'barber-photos' Storage bucket. ──
create table if not exists public.barber_photos (
  id           uuid primary key default gen_random_uuid(),
  barber_id    uuid not null references public.barbers(id) on delete cascade,
  storage_path text not null,
  caption      text,
  is_featured  boolean not null default false,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

create index if not exists idx_services_barber       on public.services(barber_id);
create index if not exists idx_bookable_slots_barber on public.bookable_slots(barber_id);
create index if not exists idx_photos_barber         on public.barber_photos(barber_id);
create index if not exists idx_photos_featured       on public.barber_photos(barber_id, is_featured);
