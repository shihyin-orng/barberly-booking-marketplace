// POST /api/stripe/webhook — the ONLY place a booking becomes 'paid'.
// The ORNG sandbox also sends events for other apps, so anything that isn't a Barberly booking is acked with 200 and ignored.
import Stripe from 'stripe';
import { supabaseAdmin, toStripeAmount, type ApiRequest, type ApiResponse, safeErr } from '../_shared.js';

// Read the RAW body ourselves — a parsed/re-serialized body breaks the signature check.
export const config = { api: { bodyParser: false } };

const stripe = new Stripe(process.env['STRIPE_SECRET_KEY'] ?? '');

async function rawBody(req: ApiRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  return Buffer.concat(chunks);
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });

  const sig = req.headers['stripe-signature'];
  if (typeof sig !== 'string') return res.status(400).json({ error: 'missing signature' });
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await rawBody(req), sig, process.env['STRIPE_WEBHOOK_SECRET'] ?? '');
  } catch {
    return res.status(400).json({ error: 'signature verification failed' });
  }

  if (event.type !== 'checkout.session.completed') return res.status(200).json({ received: true, ignored: 'event type' });
  const session = event.data.object as Stripe.Checkout.Session;

  // Not ours (e.g. the other app in this sandbox) → ack and ignore.
  const bookingId = session.metadata?.['booking_id'];
  if (session.metadata?.['app'] !== 'barberly' || !bookingId) {
    return res.status(200).json({ received: true, ignored: 'not a barberly booking' });
  }
  if (session.payment_status !== 'paid') return res.status(200).json({ received: true, ignored: 'not paid' });

  const { data: booking, error: loadError } = await supabaseAdmin
    .from('bookings').select('id, status, price, stripe_payment_intent_id').eq('id', bookingId).maybeSingle();
  if (loadError) return res.status(500).json({ error: 'could not load booking' }); // Stripe will retry
  if (!booking) {
    console.error('webhook: paid session for unknown booking', bookingId, session.id);
    return res.status(200).json({ received: true, ignored: 'unknown booking' });
  }
  const b = booking as { id: string; status: string; price: number; stripe_payment_intent_id: string | null };
  const paymentIntent = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null;

  if (b.status !== 'pending_payment') {
    // Same payment re-delivered → no-op. Anything else = money taken for a booking we can't confirm: refund manually.
    if (!(b.status === 'paid' && b.stripe_payment_intent_id === paymentIntent)) {
      console.error('webhook: REFUND NEEDED — payment for a booking that is not awaiting payment', b.id, b.status, paymentIntent);
    }
    return res.status(200).json({ received: true, ignored: `booking is ${b.status}` });
  }

  // The amount Stripe charged must match the booking's price snapshot.
  const { data: cfg, error: cfgError } = await supabaseAdmin.from('platform_settings').select('currency').single();
  if (cfgError) return res.status(500).json({ error: 'could not load currency' }); // Stripe will retry
  const currency = ((cfg as { currency: string } | null)?.currency ?? '').toLowerCase();
  if (session.currency !== currency || session.amount_total !== toStripeAmount(b.price, currency)) {
    console.error('webhook: REFUND NEEDED — amount mismatch', b.id, session.amount_total, session.currency, b.price, currency);
    return res.status(200).json({ received: true, ignored: 'amount mismatch' });
  }

  // First to pay wins; the status guard makes retries a no-op (the UNIQUE payment-intent index is a backstop).
  const { data: flipped, error: updateError } = await supabaseAdmin.from('bookings')
    .update({ status: 'paid', paid_at: new Date().toISOString(), stripe_payment_intent_id: paymentIntent })
    .eq('id', b.id).eq('status', 'pending_payment').select('id');
  if (updateError) {
    if (updateError.code === '23505') { // this payment intent is already recorded on a booking
      console.error('webhook: duplicate payment intent', b.id, paymentIntent);
      return res.status(200).json({ received: true, ignored: 'duplicate payment intent' });
    }
    console.error('webhook: update failed', b.id, safeErr(updateError));
    return res.status(500).json({ error: 'update failed' }); // Stripe will retry
  }
  if (!flipped?.length) {
    // The booking changed (e.g. cancelled) between our read and this write.
    console.error('webhook: REFUND NEEDED — booking changed before it could be marked paid', b.id, paymentIntent);
    return res.status(200).json({ received: true, ignored: 'booking changed' });
  }
  return res.status(200).json({ received: true });
}
