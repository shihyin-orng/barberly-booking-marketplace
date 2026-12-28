import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useProfile } from '@/hooks/use-profile';
import { BuyerShell } from '@/components/BuyerShell';
import { LoadingScreen } from '@/components/ShopShell';
import { supabase } from '@/integrations/supabase/client';

type Phase = 'checking' | 'paid' | 'slow' | 'missing';

/**
 * Where Stripe sends the customer after paying. It only READS the booking (RLS: own rows) and
 * waits for the webhook to flip it to paid — it never marks anything paid itself.
 */
export function BookingSuccessPage() {
  useDocumentTitle('Payment — Barberly');
  const { user, ready } = useProfile();
  const [params] = useSearchParams();
  const bookingId = params.get('booking_id') ?? '';
  const [phase, setPhase] = useState<Phase>('checking');

  useEffect(() => {
    if (!ready || !user) return;
    if (!/^[0-9a-f-]{36}$/i.test(bookingId)) { setPhase('missing'); return; }
    let stopped = false; let tries = 0;
    async function poll() {
      if (stopped) return;
      tries += 1;
      const { data } = await supabase.from('bookings').select('status').eq('id', bookingId).maybeSingle();
      if (stopped) return;
      if (!data) { setPhase('missing'); return; }
      if (data.status === 'paid') { setPhase('paid'); return; }
      if (tries >= 20) { setPhase('slow'); return; }   // ~30 s
      setTimeout(poll, 1500);
    }
    void poll();
    return () => { stopped = true; };
  }, [ready, user, bookingId]);

  if (!ready) return <LoadingScreen />;
  return <BuyerShell>
    <section className="dash-intro">
      <span className="eyebrow">PAYMENT</span>
      {!user && <><h1>Please sign in</h1><p>Sign in to see your booking.</p></>}
      {user && phase === 'checking' && <><h1>Confirming your payment…</h1><p role="status">This usually takes a few seconds.</p></>}
      {user && phase === 'paid' && <><h1>Booking confirmed!</h1><p>Your payment went through and your time is booked.</p></>}
      {user && phase === 'slow' && <><h1>Payment is still being confirmed</h1><p>Stripe hasn’t confirmed it yet. Check My bookings again in a minute — you won’t be charged twice.</p></>}
      {user && phase === 'missing' && <><h1>We couldn’t find that booking</h1><p>Check My bookings for your latest booking.</p></>}
      <p><Link to="/bookings" className="dark-button">View my bookings</Link></p>
    </section>
  </BuyerShell>;
}
