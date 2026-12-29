-- An unpaid booking used to hold its time slots forever. Now it is cancelled 60 minutes after it was made,
-- and the existing trg_free_slots_on_cancel trigger gives the slots back.
-- Safe against late payments: api/bookings/checkout.ts opens a new Stripe page only in the first 25 minutes and
-- each page lives 31 minutes, so every page is closed by minute 56 (keep in step with api/_payable.ts).
-- DEPLOY ORDER: deploy the app first, wait at least 35 minutes, then apply this. The old checkout could open a
-- page at any age, so applying this first could cancel a booking whose page is still payable.
-- First run also cancels every unpaid booking that is already older than 60 minutes.

create or replace function private.release_unpaid_bookings()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  update public.bookings set status = 'cancelled'
   where status = 'pending_payment' and created_at < now() - interval '60 minutes';
  get diagnostics v_count = row_count;
  return v_count;
end; $$;
revoke all on function private.release_unpaid_bookings() from public, anon, authenticated;

-- Runs inside the database every 5 minutes (same job name = replaced, never duplicated).
create extension if not exists pg_cron;
select cron.schedule('release-unpaid-bookings', '*/5 * * * *', 'select private.release_unpaid_bookings()');
