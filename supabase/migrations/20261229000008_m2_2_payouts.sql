-- M2.2: commission settlement — owed pool VIEW + per-shop payout batches + admin RPCs.
-- No money moves here: the admin wires the transfer in online banking, then records it.
-- Hardened vs. the course template:
--   * admin checks use private.is_admin() (public.is_admin() was dropped in migration 4)
--   * build_payout sums the SAME per-booking split the owed_bookings view shows (rate in force on
--     the Taipei paid date), and refuses if the total differs from the one the admin confirmed
--   * build_payout locks the bookings first and refuses the whole batch if any selected booking
--     isn't owed any more (two concurrent builds can't count the same booking twice)
--   * payouts has NO client write policy/grant: the three RPCs are the only writers
--   * deleting a shop, a payout or a paid booking (also via deleting its customer) is refused
--   * EXECUTE is revoked from PUBLIC (revoking only anon leaves the default PUBLIC grant in place)

-- ── payouts: a free-form batch for ONE shop (a shop has many over time) ──
create table public.payouts (
  id                    uuid primary key default gen_random_uuid(),
  shop_id               uuid not null references public.profiles(id) on delete restrict,
  shop_name             text,                          -- snapshot of profiles.display_name
  status                text not null default 'pending_transfer'
                          check (status in ('pending_transfer','transferred','cancelled')),
  gross                 integer not null check (gross >= 0),
  platform_pct          numeric(5,4),                  -- the batch's rate; NULL when its bookings span a rate change
  platform_cut          integer not null check (platform_cut >= 0),
  shop_cut              integer not null check (shop_cut >= 0),
  bookings_count        integer not null check (bookings_count > 0),
  note                  text check (char_length(note) <= 500),
  bank_reference        text check (char_length(bank_reference) <= 200),
  created_by            uuid references public.profiles(id) on delete restrict,
  created_at            timestamptz not null default now(),
  marked_transferred_at timestamptz,
  transferred_by        uuid references public.profiles(id) on delete restrict,
  constraint payouts_split_sums_to_gross check (platform_cut + shop_cut = gross),
  constraint payouts_transferred_is_stamped
    check ((status = 'transferred') = (marked_transferred_at is not null))
);
create index idx_payouts_shop   on public.payouts(shop_id);
create index idx_payouts_status on public.payouts(status);

-- bookings.payout_id was a bare uuid since M1.2; a booking is in at most one payout.
alter table public.bookings
  add constraint bookings_payout_id_fkey
  foreign key (payout_id) references public.payouts(id) on delete restrict;
create index idx_bookings_payout on public.bookings(payout_id);

-- bookings.customer_id is ON DELETE CASCADE, so deleting a customer would silently erase paid
-- bookings: the shop loses money it is owed and built payouts lose their backing rows. Refuse that.
create function private.keep_paid_bookings()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status = 'paid' then
    raise exception 'booking % is paid and must be kept for settlement', old.id;
  end if;
  return old;
end; $$;
create trigger trg_keep_paid_bookings
  before delete on public.bookings
  for each row execute function private.keep_paid_bookings();
revoke all on function private.keep_paid_bookings() from public, anon, authenticated;

-- ── owed_bookings: every paid booking that is in no payout yet, with its live split ──
-- security_invoker keeps bookings/profiles RLS in force (a shop sees only its own rows).
-- LEFT JOIN on the rate: a booking with no rate in force stays visible (NULL split) and
-- build_payout refuses it, instead of silently vanishing from the pool.
create view public.owed_bookings with (security_invoker = true) as
select b.id as booking_id, b.price, b.paid_at, b.customer_id,
       bar.shop_id, bar.id as barber_id, bar.name as barber_name,
       s.name as service_name,
       p.display_name as shop_name,
       r.platform_pct,
       round(b.price * r.platform_pct)::int             as platform_cut,
       (b.price - round(b.price * r.platform_pct))::int as shop_cut
from public.bookings b
join public.services s   on s.id = b.service_id
join public.barbers  bar on bar.id = s.barber_id
join public.profiles p   on p.id = bar.shop_id
left join lateral (
  select cr.platform_pct from public.commission_rates cr
  where cr.effective_from <= (b.paid_at at time zone 'Asia/Taipei')::date
  order by cr.effective_from desc limit 1
) r on true
where b.status = 'paid' and b.payout_id is null;

-- ── RLS ──
alter table public.payouts enable row level security;
create policy "payouts_select_admin_or_owner" on public.payouts
  for select using (private.is_admin() or shop_id = auth.uid());
-- Without this the invoker view is silently empty for the admin.
create policy "bookings_select_admin" on public.bookings
  for select using (private.is_admin());

revoke all on public.payouts, public.owed_bookings from anon, authenticated;
grant select on public.payouts, public.owed_bookings to authenticated;

-- ── build_payout: turn a selection of owed bookings of ONE shop into a pending batch ──
-- p_expected_shop_cut: the total the admin confirmed on screen (NULL skips the check).
create function public.build_payout(p_booking_ids uuid[], p_note text default null, p_expected_shop_cut int default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_wanted int; v_count int; v_shops int; v_rates int; v_unrated int;
  v_shop_id uuid; v_shop_name text; v_pct numeric(5,4);
  v_gross int; v_platform int; v_shop int;
  v_payout_id uuid; v_stamped int;
begin
  if not private.is_admin() then raise exception 'admin only'; end if;

  select count(distinct x) into v_wanted from unnest(p_booking_ids) as x;
  if v_wanted = 0 then raise exception 'select at least one booking'; end if;

  -- Lock first (fixed order, so two builds can't deadlock); the read below then sees whatever a
  -- concurrent build or cancel has committed.
  perform 1 from public.bookings where id = any(p_booking_ids) order by id for update;

  select count(*), count(distinct o.shop_id), count(distinct o.platform_pct),
         count(*) filter (where o.platform_pct is null),
         (array_agg(o.shop_id))[1], (array_agg(o.shop_name))[1], min(o.platform_pct),
         coalesce(sum(o.price), 0), coalesce(sum(o.platform_cut), 0), coalesce(sum(o.shop_cut), 0)
    into v_count, v_shops, v_rates, v_unrated, v_shop_id, v_shop_name, v_pct, v_gross, v_platform, v_shop
    from public.owed_bookings o where o.booking_id = any(p_booking_ids);

  if v_count <> v_wanted then
    raise exception 'some selected bookings are no longer owed — refresh and try again';
  end if;
  if v_shops <> 1 then
    raise exception 'all selected bookings must belong to the SAME shop (got % shops)', v_shops;
  end if;
  if v_unrated > 0 then
    raise exception 'no commission rate is in force for % selected booking(s)', v_unrated;
  end if;

  if p_expected_shop_cut is not null and p_expected_shop_cut <> v_shop then
    raise exception 'the amount changed (now %, was %) — check the new total and try again', v_shop, p_expected_shop_cut;
  end if;

  insert into public.payouts
    (shop_id, shop_name, gross, platform_pct, platform_cut, shop_cut, bookings_count, note, created_by)
  values
    (v_shop_id, v_shop_name, v_gross, case when v_rates = 1 then v_pct end, v_platform, v_shop, v_count,
     nullif(btrim(p_note), ''), auth.uid())
  returning id into v_payout_id;

  update public.bookings set payout_id = v_payout_id
   where id = any(p_booking_ids) and status = 'paid' and payout_id is null;
  get diagnostics v_stamped = row_count;
  if v_stamped <> v_count then raise exception 'bookings changed while building the payout — try again'; end if;

  return v_payout_id;
end; $$;

-- ── mark_payout_transferred: record the bank transfer (pending only; bookings are untouched) ──
create function public.mark_payout_transferred(p_payout_id uuid, p_bank_reference text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin only'; end if;
  update public.payouts
     set status = 'transferred', marked_transferred_at = now(), transferred_by = auth.uid(),
         bank_reference = nullif(btrim(p_bank_reference), '')
   where id = p_payout_id and status = 'pending_transfer';
  if not found then raise exception 'this payout is not pending any more — refresh the page'; end if;
end; $$;

-- ── cancel_payout: pending only; its bookings go back to the owed pool, the row is kept ──
create function public.cancel_payout(p_payout_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin only'; end if;
  update public.payouts set status = 'cancelled'
   where id = p_payout_id and status = 'pending_transfer';
  if not found then raise exception 'this payout is not pending any more — refresh the page'; end if;
  update public.bookings set payout_id = null where payout_id = p_payout_id;
end; $$;

revoke all on function public.build_payout(uuid[], text, int),
                       public.mark_payout_transferred(uuid, text),
                       public.cancel_payout(uuid) from public, anon;
grant execute on function public.build_payout(uuid[], text, int),
                          public.mark_payout_transferred(uuid, text),
                          public.cancel_payout(uuid) to authenticated;
