-- M2.1: Stripe Checkout payments.
-- Adds the versioned commission ratio + the PaymentIntent pointer the webhook stamps.
-- NO transactions table, NO fee columns: the platform/shop split is computed at payout-build time (M2.2).
-- Hardened vs. the course template:
--   * policies use private.is_admin() (public.is_admin() was dropped in migration 4)
--   * commission_rates: anon/authenticated get SELECT only; admin write via RLS with a WITH CHECK
--   * customers cancel only via the server API, and only a pending_payment booking (paid → refund, v2)

-- ── commission_rates: "the rate for a booking" = row with the greatest effective_from <= paid_at. ──
create table if not exists public.commission_rates (
  id             uuid primary key default gen_random_uuid(),
  effective_from date not null unique,
  platform_pct   numeric(5,4) not null check (platform_pct >= 0 and platform_pct < 1),  -- 0.2000 = 20%
  note           text
);
insert into public.commission_rates (effective_from, platform_pct, note)
  values ('2026-01-01', 0.20, 'default 20% platform / 80% shop')
  on conflict (effective_from) do nothing;

alter table public.commission_rates enable row level security;
create policy "commission_rates_select_public" on public.commission_rates
  for select using (true);
create policy "commission_rates_write_admin" on public.commission_rates
  for all using (private.is_admin()) with check (private.is_admin());

revoke all on public.commission_rates from anon, authenticated;
grant select on public.commission_rates to anon, authenticated;
grant insert, update, delete on public.commission_rates to authenticated;  -- still admin-only via RLS

-- ── bookings.stripe_payment_intent_id: reconciliation pointer + idempotency backstop. ──
-- Clients can't write these (after this migration authenticated has no UPDATE on bookings at all).
alter table public.bookings add column if not exists stripe_payment_intent_id text;
create unique index if not exists uniq_bookings_pi on public.bookings(stripe_payment_intent_id);
-- The one Checkout Session currently allowed for this booking: reused while open, expired on cancel,
-- so a booking can never have two payable pages at once.
alter table public.bookings add column if not exists stripe_checkout_session_id text;

-- ── Customer cancel now goes ONLY through POST /api/bookings/cancel, which first expires the
-- booking's Stripe Checkout page (so a cancelled, slot-released booking can't be paid afterwards).
-- Remove the direct client path: drop the cancel policy and the status UPDATE grant.
drop policy if exists "bookings_cancel_own" on public.bookings;
revoke update on public.bookings from authenticated;
