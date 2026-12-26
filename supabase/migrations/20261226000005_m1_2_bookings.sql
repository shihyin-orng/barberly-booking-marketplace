-- M1.2: customer bookings (buyer side). Based on the course skill m1.2-buyer-setup,
-- hardened so the browser can only book through create_booking() and only cancel its own:
--   * no direct INSERT on bookings (price snapshot can't be forged; the RPC is the only writer)
--   * customers may UPDATE only bookings.status, and only to 'cancelled'
--     (they can never set 'paid', paid_at, payout_id, price or service_id)
--   * booking_slots has NO client write policy/grant (RPC + cancel trigger are the only writers)
--   * create_booking: must be signed in as a customer, start slot must be in the future,
--     the first slot must be the chosen one, N back-to-back slots, atomic
--   * trigger functions live in the non-exposed `private` schema (not callable as RPCs)

-- ── bookings ──
create table if not exists public.bookings (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  service_id  uuid not null references public.services(id) on delete restrict,
  status      text not null default 'pending_payment'
                check (status in ('pending_payment','paid','cancelled')),
  price       integer not null check (price >= 0),  -- whole-unit snapshot of services.price (never ×100)
  paid_at     timestamptz,                           -- stamped in M2.1; NULL in M1.2
  payout_id   uuid,                                  -- FK to payouts added in M2.2; NULL in M1.2
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists idx_bookings_customer on public.bookings(customer_id);
create index if not exists idx_bookings_status   on public.bookings(status);
create index if not exists idx_bookings_service  on public.bookings(service_id);

create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end; $$;
drop trigger if exists trg_bookings_updated_at on public.bookings;
create trigger trg_bookings_updated_at
  before update on public.bookings
  for each row execute function private.set_updated_at();

-- ── booking_slots: the N slots a booking holds (all N, including the first) ──
create table if not exists public.booking_slots (
  booking_id uuid not null references public.bookings(id) on delete cascade,
  slot_id    uuid not null references public.bookable_slots(id) on delete restrict,
  primary key (booking_id, slot_id)
);
-- No-double-book guard: a slot belongs to at most one (live) booking.
create unique index if not exists uniq_slot_held on public.booking_slots(slot_id);
create index if not exists idx_booking_slots_booking on public.booking_slots(booking_id);

-- ── bookings_with_start: derived start/end; security_invoker keeps bookings RLS in force ──
drop view if exists public.bookings_with_start;
create view public.bookings_with_start with (security_invoker = true) as
select b.*,
       (select min(s.starts_at) from public.booking_slots bs
          join public.bookable_slots s on s.id = bs.slot_id where bs.booking_id = b.id) as starts_at,
       (select max(s.ends_at) from public.booking_slots bs
          join public.bookable_slots s on s.id = bs.slot_id where bs.booking_id = b.id) as ends_at
from public.bookings b;

-- ── RLS ──
alter table public.bookings      enable row level security;
alter table public.booking_slots enable row level security;

create policy "bookings_select_own" on public.bookings
  for select using (auth.uid() = customer_id);
create policy "bookings_select_shop_owner" on public.bookings
  for select using (
    exists (select 1 from public.services sv join public.barbers b on b.id = sv.barber_id
            where sv.id = bookings.service_id and b.shop_id = auth.uid())
  );
-- Customer cancel only: a live booking of their own may move to 'cancelled' and nothing else.
create policy "bookings_cancel_own" on public.bookings
  for update using (auth.uid() = customer_id and status <> 'cancelled')
  with check (auth.uid() = customer_id and status = 'cancelled');

-- Public read (availability anti-join); exposes only (booking_id, slot_id).
create policy "booking_slots_select_public" on public.booking_slots
  for select using (true);

revoke all on public.bookings, public.booking_slots, public.bookings_with_start from anon, authenticated;
grant select on public.bookings, public.bookings_with_start to authenticated;
grant update (status) on public.bookings to authenticated;
grant select on public.booking_slots to anon, authenticated;

-- ── create_booking: the only way to book (1 booking + N booking_slots, atomic) ──
create or replace function public.create_booking(p_service_id uuid, p_start_slot_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_barber_id uuid; v_n int; v_price int; v_start timestamptz;
  v_slot_ids uuid[] := array[]::uuid[]; v_booking_id uuid;
  v_slots record; v_prev_end timestamptz; v_count int := 0;
begin
  if v_uid is null then raise exception 'please sign in to book'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid and p.role = 'customer') then
    raise exception 'only customer accounts can book';
  end if;

  select sl.barber_id, sl.starts_at into v_barber_id, v_start
    from public.bookable_slots sl where sl.id = p_start_slot_id;
  if v_barber_id is null then raise exception 'start slot not found'; end if;
  if v_start <= now() then raise exception 'that start time has already passed'; end if;

  select s.price, s.required_slots into v_price, v_n
    from public.services s where s.id = p_service_id and s.barber_id = v_barber_id;
  if v_price is null then raise exception 'service and slot belong to different barbers'; end if;
  if v_n is null or v_n < 1 then raise exception 'service has no slot length'; end if;

  for v_slots in
    select id, starts_at, ends_at from public.bookable_slots
    where barber_id = v_barber_id and starts_at >= v_start
    order by starts_at, (id = p_start_slot_id) desc
    limit v_n
  loop
    if v_count = 0 and v_slots.id <> p_start_slot_id then
      raise exception 'start slot overlaps another slot';
    end if;
    if v_count > 0 and v_slots.starts_at <> v_prev_end then
      raise exception 'this service needs % back-to-back slots from that start time, but the barber has a gap', v_n;
    end if;
    v_slot_ids := v_slot_ids || v_slots.id;
    v_prev_end := v_slots.ends_at;
    v_count := v_count + 1;
  end loop;
  if v_count <> v_n then
    raise exception 'not enough consecutive slots from that start time for this service (needs %)', v_n;
  end if;

  insert into public.bookings(customer_id, service_id, price)
    values (v_uid, p_service_id, v_price) returning id into v_booking_id;
  insert into public.booking_slots(booking_id, slot_id)
    select v_booking_id, unnest(v_slot_ids);
  return v_booking_id;
exception when unique_violation then
  raise exception 'one or more of those time slots were just taken — pick another start time';
end; $$;
revoke execute on function public.create_booking(uuid, uuid) from public, anon;
grant execute on function public.create_booking(uuid, uuid) to authenticated;

-- ── Cancel frees the slots (delete the booking's booking_slots rows) ──
create or replace function private.free_slots_on_cancel()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    delete from public.booking_slots where booking_id = new.id;
  end if;
  return new;
end; $$;
drop trigger if exists trg_free_slots_on_cancel on public.bookings;
create trigger trg_free_slots_on_cancel
  after update of status on public.bookings
  for each row execute function private.free_slots_on_cancel();
revoke all on function private.set_updated_at(), private.free_slots_on_cancel() from public, anon, authenticated;
