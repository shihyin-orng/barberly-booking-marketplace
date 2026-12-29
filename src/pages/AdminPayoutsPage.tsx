import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useProfile } from '@/hooks/use-profile';
import { AdminShell, LoadingScreen } from '@/components/ShopShell';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { formatPrice, homeFor, taipeiDate } from '@/lib/barberly';
import { errMessage } from '@/lib/errors';
import { NO_FILTER, PAYOUT_LABELS, filterOwed, owedTotals, taipeiMonth, type OwedFilter } from '@/lib/payouts';

type Owed = Tables<'owed_bookings'>;
type Payout = Tables<'payouts'>;
type Person = { id: string; display_name: string | null; email: string | null; bank_account_name: string | null; bank_account_number: string | null };

/**
 * Admin only: pick owed bookings of ONE shop → build a payout → wire the money in online banking →
 * mark it transferred. The redirect below is convenience; RLS and the admin-guarded RPCs are the gate.
 */
export function AdminPayoutsPage() {
  useDocumentTitle('Payouts — Barberly');
  const { user, profile, role, ready, error: profileError } = useProfile();
  const navigate = useNavigate();
  const [owed, setOwed] = useState<Owed[] | null>(null);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [people, setPeople] = useState<Map<string, Person>>(new Map());
  const [currency, setCurrency] = useState('twd');
  const [error, setError] = useState('');
  const isAdmin = ready && !!profile && role === 'admin';

  useEffect(() => { if (ready && profile && role !== 'admin') navigate(homeFor(role), { replace: true }); }, [ready, profile, role, navigate]);

  const load = useCallback(async () => {
    const [o, p, s] = await Promise.all([
      supabase.from('owed_bookings').select('*').order('paid_at'),
      supabase.from('payouts').select('*').order('created_at', { ascending: false }),
      supabase.from('platform_settings').select('currency').maybeSingle(),
    ]);
    const loadError = o.error ?? p.error ?? s.error;
    if (loadError) { setError(errMessage(loadError, 'We couldn’t load payouts.')); return; }
    const owedRows = o.data ?? []; const payoutRows = p.data ?? [];
    const ids = [...new Set([...owedRows.map(r => r.customer_id), ...payoutRows.map(r => r.shop_id)].filter((v): v is string => !!v))];
    const who = ids.length
      ? await supabase.from('profiles').select('id, display_name, email, bank_account_name, bank_account_number').in('id', ids)
      : { data: [], error: null };
    if (who.error) { setError(errMessage(who.error, 'We couldn’t load account details.')); return; }
    setPeople(new Map((who.data ?? []).map(x => [x.id, x])));
    if (s.data) setCurrency(s.data.currency);
    setOwed(owedRows); setPayouts(payoutRows); setError('');
  }, []);
  useEffect(() => { if (isAdmin) void load(); }, [isAdmin, load]);

  if (profileError && !profile) return <p className="form-error" role="alert">{profileError}</p>;
  if (!isAdmin || !user) return <LoadingScreen />;
  return <AdminShell email={user.email ?? ''}>
    <section className="dash-intro">
      <span className="eyebrow">PLATFORM PAYOUTS</span>
      <h1>Pay your shops.</h1>
      <p>Pick one shop’s paid bookings, build a payout, wire the money from your bank, then mark it transferred. Nothing here moves money by itself. Dates are Taipei time.</p>
    </section>
    {error && <p className="form-error" role="alert">{error}</p>}
    {owed === null ? !error && <p role="status">Loading…</p> : <>
      <Builder owed={owed} people={people} currency={currency} onBuilt={load} />
      <Ledger payouts={payouts} people={people} currency={currency} onChanged={load} />
    </>}
  </AdminShell>;
}

function Builder({ owed, people, currency, onBuilt }: { owed: Owed[]; people: Map<string, Person>; currency: string; onBuilt: () => Promise<void> }) {
  const [rawFilter, setFilter] = useState<OwedFilter>(NO_FILTER);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const shops = useMemo(() => [...new Map(owed.map(r => [r.shop_id ?? '', r.shop_name || 'Unnamed shop'])).entries()], [owed]);
  const customers = useMemo(() => [...new Set(owed.map(r => r.customer_id ?? ''))], [owed]);
  // Once a shop or customer has nothing owed it leaves the dropdown, so its filter goes too.
  const filter = {
    ...rawFilter,
    shopId: shops.some(([id]) => id === rawFilter.shopId) ? rawFilter.shopId : '',
    customerId: customers.includes(rawFilter.customerId) ? rawFilter.customerId : '',
  };
  const customerName = (id: string | null) => { const p = people.get(id ?? ''); return p?.display_name || p?.email || 'Customer'; };

  const visible = filterOwed(owed, filter);
  // Only rows that are on screen can be in the batch, so the total always matches what gets built.
  const picked = visible.filter(r => r.booking_id && checked.has(r.booking_id));
  const pickedShop = picked[0]?.shop_id ?? null;
  const total = owedTotals(picked);
  const money = (n: number | null) => n === null ? '—' : formatPrice(n, currency);
  const selectable = (r: Owed) => !!r.booking_id && r.shop_cut !== null;

  function changeFilter(next: OwedFilter) { setFilter(next); setChecked(new Set()); setNotice(''); }
  function pickAll(rows: Owed[]) { setChecked(new Set(rows.filter(selectable).map(r => r.booking_id!))); setNotice(''); }
  function toggle(id: string) {
    setNotice('');
    setChecked(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  }
  function pickThisMonth() {
    const next = { ...NO_FILTER, shopId: filter.shopId, ...taipeiMonth(new Date().toISOString()) };
    setFilter(next); pickAll(filterOwed(owed, next));
  }
  async function build(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const { error: buildError } = await supabase.rpc('build_payout', { p_booking_ids: picked.map(r => r.booking_id!), p_note: note, p_expected_shop_cut: total.shop });
    if (buildError) setError(errMessage(buildError, 'We couldn’t build that payout.'));
    else { setNotice(`Payout built: ${money(total.shop)} for ${picked[0]?.shop_name || 'the shop'}. It’s waiting for your bank transfer below.`); setNote(''); }
    setChecked(new Set());
    await onBuilt();
    setBusy(false);
  }

  return <section className="dash-card">
    <h2>Owed to shops</h2>
    <p className="dash-help">Every paid booking that isn’t in a payout yet. One payout covers one shop.</p>
    <div className="payout-filters">
      <div><label className="field-label" htmlFor="f-shop">Shop</label><select id="f-shop" className="auth-input" value={filter.shopId} onChange={e => changeFilter({ ...filter, shopId: e.target.value })}><option value="">All shops</option>{shops.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></div>
      <div><label className="field-label" htmlFor="f-customer">Customer</label><select id="f-customer" className="auth-input" value={filter.customerId} onChange={e => changeFilter({ ...filter, customerId: e.target.value })}><option value="">All customers</option>{customers.map(id => <option key={id} value={id}>{customerName(id)}</option>)}</select></div>
      <div><label className="field-label" htmlFor="f-from">Paid from</label><input id="f-from" className="auth-input" type="date" value={filter.from} onChange={e => changeFilter({ ...filter, from: e.target.value })} /></div>
      <div><label className="field-label" htmlFor="f-to">Paid to</label><input id="f-to" className="auth-input" type="date" value={filter.to} onChange={e => changeFilter({ ...filter, to: e.target.value })} /></div>
    </div>
    <div className="dash-actions">
      <button type="button" className="outline-button" disabled={!filter.shopId} onClick={() => pickAll(visible)}>Select all shown</button>
      <button type="button" className="outline-button" disabled={!filter.shopId} onClick={pickThisMonth}>Select this shop’s owed this month</button>
      <button type="button" className="outline-button" onClick={() => changeFilter(NO_FILTER)}>Clear</button>
      {!filter.shopId && <span className="dash-help">Choose a shop to select in bulk.</span>}
    </div>
    {visible.length === 0 ? <p className="dash-help payout-empty">{owed.length ? 'No owed bookings match these filters.' : 'All settled — nothing is owed right now.'}</p> :
      <div className="payout-scroll"><table className="payout-table">
        <thead><tr><th><span className="sr-only">Select</span></th><th>Shop</th><th>Barber · Service</th><th>Customer</th><th>Paid</th><th className="is-num">Price</th><th className="is-num">Platform</th><th className="is-num">Shop gets</th></tr></thead>
        <tbody>{visible.map(r => {
          const otherShop = pickedShop !== null && r.shop_id !== pickedShop;
          const id = r.booking_id ?? '';
          return <tr key={id} className={otherShop ? 'is-off' : ''}>
            <td><input type="checkbox" aria-label={`Select ${r.shop_name ?? 'shop'}, ${r.service_name ?? 'booking'}, ${money(r.price)}`} checked={checked.has(id)} disabled={busy || otherShop || !selectable(r)} title={otherShop ? 'One payout covers one shop' : !selectable(r) ? 'No commission rate for this date' : undefined} onChange={() => toggle(id)} /></td>
            <td>{r.shop_name || 'Unnamed shop'}</td><td>{r.barber_name} · {r.service_name}</td><td>{customerName(r.customer_id)}</td><td>{r.paid_at ? taipeiDate(r.paid_at) : '—'}</td>
            <td className="is-num">{money(r.price)}</td><td className="is-num">{money(r.platform_cut)}</td><td className="is-num"><strong>{money(r.shop_cut)}</strong></td>
          </tr>;
        })}</tbody>
      </table></div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="form-notice" role="status">{notice}</p>}
    {owed.length > 0 && <form className="payout-build" onSubmit={build}>
      <p aria-live="polite"><strong>{total.count} selected</strong> · Gross {money(total.gross)} · Platform {money(total.platform)} · Shop gets <strong>{money(total.shop)}</strong></p>
      <input className="auth-input" aria-label="Note (the shop can see it)" placeholder="Note, optional — the shop can see it" maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
      <button className="dark-button" disabled={busy || picked.length === 0}>{busy ? 'Building…' : 'Build payout'}</button>
    </form>}
  </section>;
}

function Ledger({ payouts, people, currency, onChanged }: { payouts: Payout[]; people: Map<string, Person>; currency: string; onChanged: () => Promise<void> }) {
  return <section className="dash-card">
    <h2>Payouts</h2>
    <p className="dash-help">Transferred payouts are final. Cancelling a pending one puts its bookings back in the owed list.</p>
    {payouts.length === 0 ? <p className="dash-help payout-empty">No payouts yet.</p> :
      <ul className="payout-list">{payouts.map(p => <LedgerRow key={p.id} payout={p} shop={people.get(p.shop_id)} currency={currency} onChanged={onChanged} />)}</ul>}
  </section>;
}

function LedgerRow({ payout: p, shop, currency, onChanged }: { payout: Payout; shop?: Person | undefined; currency: string; onChanged: () => Promise<void> }) {
  const [step, setStep] = useState<'' | 'transfer' | 'cancel'>('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = p.status === 'pending_transfer';
  async function confirm(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    const { error: actionError } = step === 'transfer'
      ? await supabase.rpc('mark_payout_transferred', { p_payout_id: p.id, p_bank_reference: reference })
      : await supabase.rpc('cancel_payout', { p_payout_id: p.id });
    if (actionError) setError(errMessage(actionError, 'That didn’t work. Please refresh.'));
    else setStep('');
    await onChanged();
    setBusy(false);
  }
  return <li className={`dash-subcard${p.status === 'cancelled' ? ' is-cancelled' : ''}`}>
    <div className="dash-card-head">
      <h3>{p.shop_name || 'Unnamed shop'} <small>{taipeiDate(p.created_at)} · {p.bookings_count} booking{p.bookings_count === 1 ? '' : 's'}</small></h3>
      <div className="booking-meta"><strong>{formatPrice(p.shop_cut, currency)}</strong><span className="role-tag">{PAYOUT_LABELS[p.status] ?? p.status}{p.marked_transferred_at ? ` ${taipeiDate(p.marked_transferred_at)}` : ''}</span></div>
    </div>
    <p className="dash-help">Gross {formatPrice(p.gross, currency)} · Platform {formatPrice(p.platform_cut, currency)}{p.platform_pct === null ? ' (mixed rates)' : ` (${+(p.platform_pct * 100).toFixed(2)}%)`}{p.note ? ` · Note: ${p.note}` : ''}{p.bank_reference ? ` · Ref: ${p.bank_reference}` : ''}</p>
    {pending && <p className="payout-bank">{shop?.bank_account_number
      ? <>Transfer to <strong>{shop.bank_account_name || 'No account name'}</strong> · {shop.bank_account_number}</>
      : 'This shop hasn’t added a bank account yet — ask them before transferring.'}</p>}
    {pending && step === '' && <div className="dash-actions"><button type="button" className="dark-button" onClick={() => setStep('transfer')}>Mark as transferred</button><button type="button" className="outline-button" onClick={() => setStep('cancel')}>Cancel payout</button></div>}
    {pending && step !== '' && <form className="dash-actions" onSubmit={confirm}>
      {step === 'transfer'
        ? <input className="auth-input payout-ref" aria-label="Bank reference" placeholder="Bank reference, optional" maxLength={200} value={reference} onChange={e => setReference(e.target.value)} autoFocus />
        : <span>Put {p.bookings_count === 1 ? 'this booking' : `these ${p.bookings_count} bookings`} back in the owed list?</span>}
      <button className="dark-button" disabled={busy}>{busy ? 'Saving…' : step === 'transfer' ? `Yes, I sent ${formatPrice(p.shop_cut, currency)}` : 'Yes, cancel payout'}</button>
      <button type="button" className="outline-button" disabled={busy} onClick={() => setStep('')}>Back</button>
    </form>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </li>;
}
