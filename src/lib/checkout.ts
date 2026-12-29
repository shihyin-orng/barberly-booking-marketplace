import { supabase } from '@/integrations/supabase/client';

/**
 * Ask our server for a Stripe Checkout page for one of the signed-in customer's pending_payment
 * bookings, then send the browser there. Returns an error, or never returns (redirect).
 * `retry` is false when the server refused (409: time passed, hold ran out, already paid or cancelled), so trying again won't help.
 */
export async function startCheckout(bookingId: string): Promise<{ message: string; retry: boolean } | null> {
  const r = await postBooking('/api/bookings/checkout', bookingId);
  if (!r.ok || !r.body.url) return {
    message: r.body.error ? `Payment page unavailable: ${r.body.error}.` : 'Payment page unavailable — please try again.',
    retry: r.status !== 409,
  };
  window.location.assign(r.body.url);
  return null;
}

/** Cancel one of the customer's unpaid bookings (the server closes its Stripe page first). Returns an error message or null. */
export async function cancelBooking(bookingId: string): Promise<string | null> {
  const r = await postBooking('/api/bookings/cancel', bookingId);
  return r.ok ? null : (r.body.error ? `Couldn’t cancel: ${r.body.error}.` : 'We couldn’t cancel that booking.');
}

async function postBooking(path: string, bookingId: string): Promise<{ ok: boolean; status: number; body: { url?: string; error?: string } }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, status: 401, body: { error: 'please sign in again' } };
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ booking_id: bookingId }),
    });
    return { ok: res.ok, status: res.status, body: (await res.json().catch(() => ({}))) as { url?: string; error?: string } };
  } catch {
    return { ok: false, status: 0, body: {} };
  }
}
