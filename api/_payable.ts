// Pure helper (no env, no network) so it can be unit-tested.
// An unpaid booking holds its time for 60 minutes, then migration 9's job cancels it and frees the slots.
// A Stripe page lives 31 minutes (Stripe's minimum is 30), so a NEW page is only opened in the first
// 25 minutes: 25 + 31 = 56 < 60, i.e. every page is closed before the booking is cancelled.
// Known limit: a page opened just before the start can still be paid until it closes (at most 31 minutes),
// because Stripe allows no shorter page; refusing it would mean no online payment for last-minute bookings.
// Keep in step with private.release_unpaid_bookings() in supabase/migrations.
export const HOLD_MINUTES = 60;
export const CHECKOUT_MINUTES = 31;
export const NEW_CHECKOUT_WINDOW_MINUTES = 25;

/** 'started': the appointment has begun (or has no slots). 'late': too old for a new payment page. */
export function paymentBlock(slotStarts: string[], createdAt: string, now: number): 'started' | 'late' | null {
  const start = Math.min(...slotStarts.map(s => Date.parse(s))); // no slots → Infinity
  if (!Number.isFinite(start) || start <= now) return 'started';
  const age = now - Date.parse(createdAt);
  return age <= NEW_CHECKOUT_WINDOW_MINUTES * 60_000 ? null : 'late'; // an unreadable date is 'late'
}
