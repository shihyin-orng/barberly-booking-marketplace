import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useProfile } from '@/hooks/use-profile';
import { LoadingScreen, ShopShell } from '@/components/ShopShell';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { formatPrice, homeFor, taipeiDate } from '@/lib/barberly';
import { errMessage } from '@/lib/errors';
import { PAYOUT_LABELS, filterOwed, NO_FILTER, owedTotals, payoutTotals, taipeiMonth } from '@/lib/payouts';

type Owed = Tables<'owed_bookings'>;
type Payout = Tables<'payouts'>;
type Batched = { id: string; price: number; paid_at: string | null; payout_id: string | null; services: { name: string; barbers: { name: string } | null } | null };

/** Read-only mirror of /admin/payouts for one shop (all its barbers together). */
export function ShopEarningsPage() {
  useDocumentTitle('Earnings — Barberly');
  const { user, profile, role, ready, error: profileError } = useProfile();
  const navigate = useNavigate();
  const [owed, setOwed] = useState<Owed[] | null>(null);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [batched, setBatched] = useState<Batched[]>([]);
  const [currency, setCurrency] = useState('twd');
  const [error, setError] = useState('');
  const isShop = ready && !!profile && role === 'shop';
  const shopId = user?.id;

  useEffect(() => { if (ready && profile && role !== 'shop') navigate(homeFor(role), { replace: true }); }, [ready, profile, role, navigate]);
  useEffect(() => {
    if (!isShop || !shopId) return;
    void (async () => {
      const [o, p, s] = await Promise.all([
        supabase.from('owed_bookings').select('*').eq('shop_id', shopId).order('paid_at', { ascending: false }),
        // Cancelled batches are left out: their bookings are owed again.
        supabase.from('payouts').select('*').eq('shop_id', shopId).neq('status', 'cancelled').order('created_at', { ascending: false }),
        supabase.from('platform_settings').select('currency').maybeSingle(),
      ]);
      const ids = (p.data ?? []).map(x => x.id);
      const b = ids.length
        ? await supabase.from('bookings').select('id, price, paid_at, payout_id, services(name, barbers(name))').in('payout_id', ids).order('paid_at', { ascending: false })
        : { data: [], error: null };
      const loadError = o.error ?? p.error ?? s.error ?? b.error;
      if (loadError) { setError(errMessage(loadError, 'We couldn’t load your earnings.')); return; }
      if (s.data) setCurrency(s.data.currency);
      setBatched((b.data ?? []) as Batched[]); setPayouts(p.data ?? []); setOwed(o.data ?? []);
    })();
  }, [isShop, shopId]);

  if (profileError && !profile) return <p className="form-error" role="alert">{profileError}</p>;
  if (!isShop || !user || !profile) return <LoadingScreen />;
  const money = (n: number | null) => n === null ? '—' : formatPrice(n, currency);
  const owedSum = owedTotals(owed ?? []);
  const inPayouts = payoutTotals(payouts);
  const pending = payoutTotals(payouts.filter(p => p.status === 'pending_transfer'));
  const transferred = payoutTotals(payouts.filter(p => p.status === 'transferred'));
  const month = { ...NO_FILTER, ...taipeiMonth(new Date().toISOString()) };
  const paidThisMonth = [...filterOwed((owed ?? []).map(r => ({ ...r, customer_id: null })), month), ...filterOwed(batched.map(r => ({ ...r, shop_id: null, customer_id: null })), month)];
  const monthGross = paidThisMonth.reduce((sum, r) => sum + (r.price ?? 0), 0);

  return <ShopShell email={user.email ?? ''} shopName={profile.display_name}>
    <section className="dash-intro">
      <span className="eyebrow">EARNINGS</span>
      <h1>What you’ve earned.</h1>
      <p>We settle and pay out your earnings in batches. 平台會分批結算並撥款給你。Dates are Taipei time.</p>
    </section>
    {error && <p className="form-error" role="alert">{error}</p>}
    {owed === null ? !error && <p role="status">Loading…</p> : <>
      <dl className="earning-tiles">
        <div className="dash-card"><dt>Not paid out yet</dt><dd>{money(owedSum.shop)}</dd></div>
        <div className="dash-card"><dt>Payout pending</dt><dd>{money(pending.shop)}</dd></div>
        <div className="dash-card"><dt>Transferred to you</dt><dd>{money(transferred.shop)}</dd></div>
      </dl>
      <p className="dash-help">All time: {owedSum.count + inPayouts.count} paid bookings · Customers paid {money(owedSum.gross + inPayouts.gross)} · Platform fee {money(owedSum.platform + inPayouts.platform)} · Your earnings <strong>{money(owedSum.shop + inPayouts.shop)}</strong>. This month: {paidThisMonth.length} paid booking{paidThisMonth.length === 1 ? '' : 's'}, customers paid {money(monthGross)}.</p>
      <section className="dash-card">
        <h2>Not paid out yet</h2>
        <p className="dash-help">尚未撥款 — waiting for the next payout.</p>
        {owed.length === 0 ? <p className="dash-help payout-empty">Nothing waiting.</p> : <div className="payout-scroll"><table className="payout-table">
          <thead><tr><th>Barber · Service</th><th>Paid</th><th className="is-num">Price</th><th className="is-num">Platform fee</th><th className="is-num">You get</th></tr></thead>
          <tbody>{owed.map(r => <tr key={r.booking_id}><td>{r.barber_name} · {r.service_name}</td><td>{r.paid_at ? taipeiDate(r.paid_at) : '—'}</td><td className="is-num">{money(r.price)}</td><td className="is-num">{money(r.platform_cut)}</td><td className="is-num"><strong>{money(r.shop_cut)}</strong></td></tr>)}</tbody>
        </table></div>}
      </section>
      <section className="dash-card">
        <h2>In a payout</h2>
        <p className="dash-help">已納入撥款 — Pending means we’re about to transfer it; Transferred means it’s been sent to your bank.</p>
        {payouts.length === 0 ? <p className="dash-help payout-empty">No payouts yet.</p> : <ul className="payout-list">{payouts.map(p => <li key={p.id} className="dash-subcard">
          <div className="dash-card-head">
            <h3>Payout {taipeiDate(p.created_at)} <small>{p.bookings_count} booking{p.bookings_count === 1 ? '' : 's'}</small></h3>
            <div className="booking-meta"><strong>{money(p.shop_cut)}</strong><span className="role-tag">{PAYOUT_LABELS[p.status] ?? p.status}{p.marked_transferred_at ? ` ${taipeiDate(p.marked_transferred_at)}` : ''}</span></div>
          </div>
          <p className="dash-help">Customers paid {money(p.gross)} · Platform fee {money(p.platform_cut)}{p.note ? ` · Note: ${p.note}` : ''}{p.bank_reference ? ` · Ref: ${p.bank_reference}` : ''}</p>
          <ul className="payout-bookings">{batched.filter(b => b.payout_id === p.id).map(b => <li key={b.id}>{b.paid_at ? taipeiDate(b.paid_at) : '—'} · {b.services?.barbers?.name ?? 'Barber'} · {b.services?.name ?? 'Service'} · {money(b.price)}</li>)}</ul>
        </li>)}</ul>}
      </section>
    </>}
  </ShopShell>;
}
