// POST /api/bookings/checkout  { booking_id }  (Authorization: Bearer <Supabase access token>)
// Returns a Stripe Checkout page for the caller's own pending_payment booking.
// One payable page per booking: an open session is reused, never duplicated.
// Refused once the appointment has started, or when the unpaid hold is about to run out (see _payable.ts).
import Stripe from 'stripe';
import { supabaseAdmin, SITE_URL, toStripeAmount, userFromRequest, readBookingId, type ApiRequest, type ApiResponse, safeErr } from '../_shared.js';
import { CHECKOUT_MINUTES, paymentBlock } from '../_payable.js';

const stripe = new Stripe(process.env['STRIPE_SECRET_KEY'] ?? '');

type BookingRow = {
  id: string; customer_id: string; status: string; price: number; created_at: string; stripe_checkout_session_id: string | null;
  booking_slots: { bookable_slots: { starts_at: string } | null }[];
  services: { name: string; barber_id: string; barbers: { name: string } | null } | null;
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });
  const user = await userFromRequest(req);
  if (!user) return res.status(401).json({ error: 'sign in required' });
  const bookingId = readBookingId(req);
  if (!bookingId) return res.status(400).json({ error: 'invalid booking_id' });

  // Price comes from the booking's snapshot (M1.2) — never from the client.
  const { data, error } = await supabaseAdmin
    .from('bookings')
    .select('id, customer_id, status, price, created_at, stripe_checkout_session_id, booking_slots(bookable_slots(starts_at)), services(name, barber_id, barbers(name))')
    .eq('id', bookingId)
    .maybeSingle();
  const booking = data as unknown as BookingRow | null;
  if (error) { console.error('load booking failed', error.code, safeErr(error)); return res.status(500).json({ error: 'could not load booking' }); }
  if (!booking || booking.customer_id !== user.id) return res.status(404).json({ error: 'booking not found' });
  if (booking.status !== 'pending_payment') return res.status(409).json({ error: 'booking is not awaiting payment' });

  const block = paymentBlock(
    booking.booking_slots.flatMap(s => s.bookable_slots ? [s.bookable_slots.starts_at] : []), booking.created_at, Date.now());

  try {
    // Reuse the current session while it is still open; if it was already paid, wait for the webhook.
    if (booking.stripe_checkout_session_id) {
      const prev = await stripe.checkout.sessions.retrieve(booking.stripe_checkout_session_id);
      if (prev.status === 'complete') return res.status(409).json({ error: 'payment received, confirming it now' });
      if (prev.status === 'open') {
        // Too late to pay: also close the page that may still be open in another tab.
        if (block === 'started') await stripe.checkout.sessions.expire(prev.id);
        else if (prev.url) return res.status(200).json({ url: prev.url });
      }
    }
    if (block === 'started') return res.status(409).json({ error: 'this appointment time has already passed' });
    if (block === 'late') return res.status(409).json({ error: 'the time to pay has run out, please cancel it in My bookings and book again' });

    const { data: cfg, error: cfgError } = await supabaseAdmin.from('platform_settings').select('currency').single();
    if (cfgError || !cfg) return res.status(500).json({ error: 'could not load currency' });
    const currency = (cfg as { currency: string }).currency.toLowerCase();

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{
        price_data: {
          currency,
          product_data: { name: `${booking.services?.name ?? 'Booking'} @ ${booking.services?.barbers?.name ?? 'Barberly'}` },
          unit_amount: toStripeAmount(booking.price, currency), // TWD 300 → 30000 (NT$300.00)
        },
        quantity: 1,
      }],
      metadata: { app: 'barberly', booking_id: booking.id, customer_id: booking.customer_id },
      client_reference_id: booking.id,
      ...(user.email ? { customer_email: user.email } : {}),
      // Stripe's minimum lifetime is 30 min from when IT receives the call; 31 leaves room for latency.
      expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60,
      // Fixed site URL (not the request's Origin header) so the redirect can't be pointed elsewhere.
      success_url: `${SITE_URL}/bookings/success?booking_id=${booking.id}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${SITE_URL}/barbers/${booking.services?.barber_id ?? ''}`,
    });

    // Record it only if the booking still points at the session we checked (guards a double click).
    const { data: saved, error: saveError } = await supabaseAdmin.from('bookings')
      .update({ stripe_checkout_session_id: session.id })
      .eq('id', booking.id).eq('status', 'pending_payment')
      .filter('stripe_checkout_session_id', booking.stripe_checkout_session_id ? 'eq' : 'is', booking.stripe_checkout_session_id ?? null)
      .select('id');
    if (saveError || !saved?.length) {
      await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
      return res.status(409).json({ error: 'booking changed, please try again' });
    }
    return res.status(200).json({ url: session.url });
  } catch (e) {
    console.error('checkout: stripe error', safeErr(e));
    return res.status(502).json({ error: 'payment page could not be created' });
  }
}
