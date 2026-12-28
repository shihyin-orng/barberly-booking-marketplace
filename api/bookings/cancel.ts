// POST /api/bookings/cancel  { booking_id }  (Authorization: Bearer <Supabase access token>)
// Cancels the caller's own pending_payment booking AND closes its Stripe page first,
// so a cancelled (slot-released) booking can't be paid afterwards.
import Stripe from 'stripe';
import { supabaseAdmin, userFromRequest, readBookingId, type ApiRequest, type ApiResponse } from '../_shared.js';

const stripe = new Stripe(process.env['STRIPE_SECRET_KEY'] ?? '');

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });
  const user = await userFromRequest(req);
  if (!user) return res.status(401).json({ error: 'sign in required' });
  const bookingId = readBookingId(req);
  if (!bookingId) return res.status(400).json({ error: 'invalid booking_id' });

  const { data, error } = await supabaseAdmin.from('bookings')
    .select('id, customer_id, status, stripe_checkout_session_id').eq('id', bookingId).maybeSingle();
  const booking = data as { id: string; customer_id: string; status: string; stripe_checkout_session_id: string | null } | null;
  if (error) { console.error('load booking failed', error.code, error.message); return res.status(500).json({ error: 'could not load booking' }); }
  if (!booking || booking.customer_id !== user.id) return res.status(404).json({ error: 'booking not found' });
  if (booking.status !== 'pending_payment') return res.status(409).json({ error: 'only an unpaid booking can be cancelled' });

  if (booking.stripe_checkout_session_id) {
    try {
      const s = await stripe.checkout.sessions.retrieve(booking.stripe_checkout_session_id);
      if (s.status === 'complete') return res.status(409).json({ error: 'payment already received' });
      if (s.status === 'open') {
        const closed = await stripe.checkout.sessions.expire(s.id);
        if (closed.status !== 'expired') return res.status(409).json({ error: 'payment in progress' });
      }
    } catch (e) {
      // e.g. it completed between retrieve and expire — don't cancel a booking that may be paid.
      console.error('cancel: could not close checkout', booking.id, e instanceof Error ? e.message : e);
      return res.status(409).json({ error: 'payment in progress, try again shortly' });
    }
  }

  // The free_slots_on_cancel trigger releases the held slots.
  const { data: done, error: updateError } = await supabaseAdmin.from('bookings')
    .update({ status: 'cancelled' }).eq('id', booking.id).eq('status', 'pending_payment').select('id');
  if (updateError) return res.status(500).json({ error: 'could not cancel' });
  if (!done?.length) return res.status(409).json({ error: 'booking changed, refresh and try again' });
  return res.status(200).json({ cancelled: true });
}
