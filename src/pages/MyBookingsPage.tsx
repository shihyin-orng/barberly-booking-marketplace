import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useProfile } from '@/hooks/use-profile';
import { BuyerShell } from '@/components/BuyerShell';
import { LoadingScreen } from '@/components/ShopShell';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { formatPrice, taipeiDate, taipeiTime } from '@/lib/barberly';
import { canStillPay, STATUS_LABELS } from '@/lib/booking';
import { errMessage } from '@/lib/errors';
import { cancelBooking, startCheckout } from '@/lib/checkout';

type Row = Tables<'bookings_with_start'>;
type ServiceInfo = { id: string; name: string; barber_id: string; barbers: { name: string } | null };

/** The signed-in customer's own bookings (RLS: auth.uid() = customer_id), newest start first. */
export function MyBookingsPage() {
  useDocumentTitle('My bookings — Barberly');
  const { user, role, ready, error: loadError } = useProfile();
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [services, setServices] = useState<Map<string, ServiceInfo>>(new Map());
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  useEffect(() => { if (ready && role === 'shop') navigate('/shop', { replace: true }); }, [ready, role, navigate]);

  const load = useCallback(async () => {
    if (!user) return;
    const { data, error: rowsError } = await supabase.from('bookings_with_start').select('*')
      .eq('customer_id', user.id).order('starts_at', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false });
    if (rowsError) { setError(errMessage(rowsError, 'We couldn’t load your bookings.')); return; }
    const ids = [...new Set((data ?? []).map(r => r.service_id).filter((v): v is string => !!v))];
    const { data: svc, error: svcError } = ids.length
      ? await supabase.from('services').select('id, name, barber_id, barbers(name)').in('id', ids)
      : { data: [], error: null };
    if (svcError) { setError(errMessage(svcError, 'We couldn’t load your bookings.')); return; }
    setServices(new Map((svc as ServiceInfo[]).map(s => [s.id, s])));
    setRows(data ?? []); setError('');
  }, [user]);

  useEffect(() => { if (ready) void load(); }, [ready, load]);

  async function cancel(id: string) {
    setBusyId(id); setError('');
    // Server closes the Stripe page, then cancels; the trg_free_slots_on_cancel trigger frees the slots.
    const cancelError = await cancelBooking(id);
    setBusyId('');
    await load();
    if (cancelError) setError(cancelError);  // after load(), which clears the error
  }

  async function pay(id: string) {
    setBusyId(id); setError('');
    const payError = await startCheckout(id);
    if (payError) { await load(); setBusyId(''); setError(payError.message); }  // after load(), which clears the error
  }

  if (!ready || !user || role === 'shop') return <LoadingScreen />;
  return <BuyerShell>
    <section className="dash-intro">
      <span className="eyebrow">YOUR CHAIR IS SAVED</span>
      <h1>My bookings</h1>
      <p>Times are Taipei time (GMT+8). A Reserved time is held for about an hour. Start your payment within 25 minutes of booking, or it’s cancelled automatically. Paid bookings can’t be cancelled here.</p>
    </section>
    {(error || loadError) && <p className="form-error" role="alert">{error || loadError}</p>}
    {rows === null && !error && <p role="status">Loading…</p>}
    {rows !== null && rows.length === 0 && <div className="dash-card"><p>No bookings yet. <Link to="/barbers" className="underline">Find a barber</Link></p></div>}
    {rows !== null && rows.length > 0 && <ul className="booking-list">{rows.map(r => {
      const svc = r.service_id ? services.get(r.service_id) : undefined;
      const live = r.status !== 'cancelled';
      return <li key={r.id} className={`dash-card booking-row${live ? '' : ' is-cancelled'}`}>
        <div>
          <h3>{svc?.barbers?.name ?? 'Barber'} · {svc?.name ?? 'Service'}</h3>
          <p className="dash-help">{r.starts_at && r.ends_at ? `${taipeiDate(r.starts_at)} ${taipeiTime(r.starts_at)}–${taipeiTime(r.ends_at)}` : 'Time released (cancelled)'}</p>
        </div>
        <div className="booking-meta">
          <strong>{formatPrice(r.price ?? 0)}</strong>
          <span className="role-tag">{STATUS_LABELS[r.status ?? ''] ?? r.status}</span>
          {r.status === 'pending_payment' && r.id && <>
            {canStillPay(r.starts_at) && <button className="dark-button" onClick={() => pay(r.id!)} disabled={busyId === r.id}>{busyId === r.id ? 'Working…' : 'Pay now'}</button>}
            <button className="outline-button" onClick={() => cancel(r.id!)} disabled={busyId === r.id}>Cancel</button>
          </>}
        </div>
      </li>;
    })}</ul>}
  </BuyerShell>;
}
