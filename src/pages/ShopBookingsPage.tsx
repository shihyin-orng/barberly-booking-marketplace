import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CalendarPlus, Plus, Trash2 } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useProfile } from '@/hooks/use-profile';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { CATEGORY_LABELS, SERVICE_CATEGORIES, formatPrice, generateDaySlots, movedSlot, parsePrice, taipeiDate, taipeiTime, type ServiceCategory } from '@/lib/barberly';
import { LoadingScreen, ShopShell } from '@/components/ShopShell';

type Barber = Tables<'barbers'>;
type Service = Tables<'services'>;
type Slot = Tables<'bookable_slots'>;
type Settings = { currency: string; slot_minutes: number };

export function ShopBookingsPage() {
  useDocumentTitle('Schedule & Services — Barberly');
  const { user, profile, role, ready } = useProfile();
  const navigate = useNavigate();
  const [barbers, setBarbers] = useState<Barber[] | null>(null);
  const [barberId, setBarberId] = useState('');
  const [settings, setSettings] = useState<Settings>({ currency: 'twd', slot_minutes: 30 });
  const [error, setError] = useState('');

  useEffect(() => { if (ready && profile && role !== 'shop') navigate('/barbers', { replace: true }); }, [ready, profile, role, navigate]);
  useEffect(() => {
    if (!user || role !== 'shop') return;
    void supabase.from('platform_settings').select('currency, slot_minutes').maybeSingle().then(({ data }) => { if (data) setSettings(data); });
    void supabase.from('barbers').select('*').eq('shop_id', user.id).order('created_at').then(({ data, error: loadError }) => {
      if (loadError) { setError('We couldn’t load your barbers.'); return; }
      setBarbers(data);
      setBarberId(current => current || data[0]?.id || '');
    });
  }, [user, role]);

  if (!ready || !user || !profile || role !== 'shop') return <LoadingScreen />;
  return (
    <ShopShell email={user.email ?? ''} shopName={profile.display_name}>
      <section className="dash-intro">
        <Link to="/shop" className="back-link"><ArrowLeft size={16} /> Back to your shop</Link>
        <span className="eyebrow">SCHEDULE &amp; SERVICES</span>
        <h1>What you offer, and when.</h1>
        <p>Prices are whole {settings.currency.toUpperCase()}. Times are Taipei time, in {settings.slot_minutes}-minute slots.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>
      {barbers === null ? <p role="status">Loading…</p> : barbers.length === 0 ? (
        <section className="dash-card dash-locked"><h2>No barbers yet</h2><p>Add a barber on <Link to="/shop">your shop page</Link> first.</p></section>
      ) : (
        <>
          <div className="barber-tabs" role="tablist" aria-label="Barber">
            {barbers.map(b => <button key={b.id} role="tab" aria-selected={b.id === barberId} className={b.id === barberId ? 'is-active' : ''} onClick={() => setBarberId(b.id)}>{b.name}</button>)}
          </div>
          {barberId && <ServicesEditor key={`s-${barberId}`} barberId={barberId} currency={settings.currency} />}
          {barberId && <SlotPublisher key={`t-${barberId}`} barberId={barberId} slotMinutes={settings.slot_minutes} />}
        </>
      )}
    </ShopShell>
  );
}

type ServiceForm = { name: string; category: ServiceCategory; price: string; required_slots: string };
function toPayload(form: ServiceForm): { error: string } | { values: { name: string; category: ServiceCategory; price: number; required_slots: number } } {
  const price = parsePrice(form.price);
  const slots = Number(form.required_slots);
  if (!form.name.trim()) return { error: 'Service name is required.' };
  if (price === null) return { error: 'Price must be a whole number (no decimals).' };
  if (!Number.isInteger(slots) || slots < 1 || slots > 48) return { error: 'Slots must be a whole number from 1.' };
  return { values: { name: form.name.trim(), category: form.category, price, required_slots: slots } };
}

function ServiceFields({ form, onChange }: { form: ServiceForm; onChange: (f: ServiceForm) => void }) {
  return (
    <>
      <input className="auth-input" aria-label="Service name" placeholder="e.g. Men’s Haircut" value={form.name} onChange={e => onChange({ ...form, name: e.target.value })} required />
      <select className="auth-input" aria-label="Category" value={form.category} onChange={e => onChange({ ...form, category: e.target.value as ServiceCategory })}>
        {SERVICE_CATEGORIES.map(c => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
      </select>
      <input className="auth-input" aria-label="Price" inputMode="numeric" placeholder="Price" value={form.price} onChange={e => onChange({ ...form, price: e.target.value })} required />
      <input className="auth-input" aria-label="Slots needed" type="number" min={1} max={48} step={1} value={form.required_slots} onChange={e => onChange({ ...form, required_slots: e.target.value })} required />
    </>
  );
}

function ServicesEditor({ barberId, currency }: { barberId: string; currency: string }) {
  const empty: ServiceForm = { name: '', category: 'cut', price: '', required_slots: '1' };
  const [services, setServices] = useState<Service[] | null>(null);
  const [form, setForm] = useState<ServiceForm>(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase.from('services').select('*').eq('barber_id', barberId).order('created_at');
    if (loadError) setError('We couldn’t load services.'); else setServices(data);
  }, [barberId]);
  useEffect(() => { void load(); }, [load]);
  async function add(event: FormEvent) {
    event.preventDefault(); setError('');
    const parsed = toPayload(form);
    if ('error' in parsed) { setError(parsed.error); return; }
    setBusy(true);
    const { error: addError } = await supabase.from('services').insert({ barber_id: barberId, ...parsed.values });
    setBusy(false);
    if (addError) { setError('Adding the service failed.'); return; }
    setForm(empty); await load();
  }
  return (
    <section className="dash-card">
      <h2>Services</h2>
      <p className="dash-help">Name, category, price in whole {currency.toUpperCase()}, and how many slots it takes.</p>
      <div className="service-row service-head" aria-hidden="true"><span>Service</span><span>Category</span><span>Price ({currency.toUpperCase()})</span><span>Slots</span><span /></div>
      {services === null ? <p role="status">Loading…</p> : services.map(s => <ServiceRow key={s.id} service={s} currency={currency} onChanged={load} />)}
      <form className="service-row service-new" onSubmit={add}>
        <ServiceFields form={form} onChange={setForm} />
        <button className="dark-button" disabled={busy}><Plus size={14} />{busy ? 'Adding…' : 'Add'}</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}

function ServiceRow({ service, currency, onChanged }: { service: Service; currency: string; onChanged: () => Promise<void> }) {
  const initial: ServiceForm = { name: service.name, category: service.category as ServiceCategory, price: String(service.price), required_slots: String(service.required_slots) };
  const [form, setForm] = useState<ServiceForm>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  async function save(event: FormEvent) {
    event.preventDefault(); setError('');
    const parsed = toPayload(form);
    if ('error' in parsed) { setError(parsed.error); return; }
    setBusy(true);
    const { error: saveError } = await supabase.from('services').update(parsed.values).eq('id', service.id);
    setBusy(false);
    if (saveError) setError('Saving failed.'); else await onChanged();
  }
  async function remove() {
    if (!window.confirm(`Delete ${service.name}?`)) return;
    const { error: deleteError } = await supabase.from('services').delete().eq('id', service.id);
    if (deleteError) setError('Deleting failed.'); else await onChanged();
  }
  return (
    <form className="service-row" onSubmit={save} title={`${service.name} · ${formatPrice(service.price, currency)}`}>
      <ServiceFields form={form} onChange={setForm} />
      <div className="row-actions">
        <button className="outline-button" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="icon-button" onClick={remove} aria-label={`Delete ${service.name}`}><Trash2 size={14} /></button>
      </div>
      {error && <p className="form-error row-error" role="alert">{error}</p>}
    </form>
  );
}

function SlotPublisher({ barberId, slotMinutes }: { barberId: string; slotMinutes: number }) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [date, setDate] = useState(() => taipeiDate(new Date().toISOString()));
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('17:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    const since = new Date(); since.setHours(0, 0, 0, 0);
    const { data, error: loadError } = await supabase.from('bookable_slots').select('*').eq('barber_id', barberId).gte('starts_at', since.toISOString()).order('starts_at');
    if (loadError) setError('We couldn’t load times.'); else setSlots(data);
  }, [barberId]);
  useEffect(() => { void load(); }, [load]);
  const byDate = useMemo(() => {
    const groups = new Map<string, Slot[]>();
    for (const s of slots ?? []) { const d = taipeiDate(s.starts_at); groups.set(d, [...(groups.get(d) ?? []), s]); }
    return [...groups.entries()];
  }, [slots]);

  async function publish(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    const generated = generateDaySlots(date, start, end, slotMinutes);
    if (!generated.length) { setError(`Pick an end time at least ${slotMinutes} minutes after the start.`); return; }
    setBusy(true);
    const { data, error: publishError } = await supabase.from('bookable_slots')
      .upsert(generated.map(s => ({ barber_id: barberId, ...s })), { onConflict: 'barber_id,starts_at', ignoreDuplicates: true })
      .select('id');
    setBusy(false);
    if (publishError) { setError('Publishing failed. Please try again.'); return; }
    const added = data?.length ?? 0;
    setNotice(`${added} slot${added === 1 ? '' : 's'} published for ${date}${added < generated.length ? ` (${generated.length - added} already existed)` : ''}.`);
    await load();
  }
  async function clearDay(day: string, daySlots: Slot[]) {
    if (!window.confirm(`Remove all ${daySlots.length} times on ${day}?`)) return;
    const { error: deleteError } = await supabase.from('bookable_slots').delete().in('id', daySlots.map(s => s.id));
    if (deleteError) setError('Removing failed.'); else await load();
  }
  return (
    <section className="dash-card">
      <h2>Bookable times</h2>
      <p className="dash-help">Publish a day’s opening hours and we cut them into {slotMinutes}-minute slots.</p>
      <form className="slot-form" onSubmit={publish}>
        <div><label className="field-label" htmlFor="slot-date">Date</label><input id="slot-date" className="auth-input" type="date" value={date} onChange={e => setDate(e.target.value)} required /></div>
        <div><label className="field-label" htmlFor="slot-start">From</label><input id="slot-start" className="auth-input" type="time" step={slotMinutes * 60} value={start} onChange={e => setStart(e.target.value)} required /></div>
        <div><label className="field-label" htmlFor="slot-end">To</label><input id="slot-end" className="auth-input" type="time" step={slotMinutes * 60} value={end} onChange={e => setEnd(e.target.value)} required /></div>
        <button className="dark-button" disabled={busy}><CalendarPlus size={15} />{busy ? 'Publishing…' : 'Publish slots'}</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-notice" role="status">{notice}</p>}
      {slots === null ? <p role="status">Loading…</p> : byDate.length === 0 ? <p className="dash-help">No upcoming times yet.</p> : byDate.map(([day, daySlots]) => (
        <div key={day} className="slot-day">
          <div className="dash-card-head"><h3>{day} <small>{daySlots.length} slots</small></h3><button type="button" className="outline-button" onClick={() => clearDay(day, daySlots)}><Trash2 size={13} /> Clear day</button></div>
          <ul className="slot-chips">{daySlots.map(s => <SlotChip key={s.id} slot={s} slotMinutes={slotMinutes} onChanged={load} onError={setError} />)}</ul>
        </div>
      ))}
    </section>
  );
}

function SlotChip({ slot, slotMinutes, onChanged, onError }: { slot: Slot; slotMinutes: number; onChanged: () => Promise<void>; onError: (m: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [time, setTime] = useState(taipeiTime(slot.starts_at));
  async function save() {
    const moved = movedSlot(taipeiDate(slot.starts_at), time, slotMinutes);
    if (!moved) { onError('That time doesn’t fit in the day.'); return; }
    const { error } = await supabase.from('bookable_slots').update(moved).eq('id', slot.id);
    if (error) { onError(error.code === '23505' ? 'There is already a slot at that time.' : 'Moving the slot failed.'); return; }
    setEditing(false); await onChanged();
  }
  async function remove() {
    const { error } = await supabase.from('bookable_slots').delete().eq('id', slot.id);
    if (error) onError('Removing failed.'); else await onChanged();
  }
  if (editing) return (
    <li className="slot-chip is-editing">
      <input type="time" aria-label="New start time" step={slotMinutes * 60} value={time} onChange={e => setTime(e.target.value)} />
      <button type="button" onClick={save}>Save</button>
      <button type="button" onClick={() => { setEditing(false); setTime(taipeiTime(slot.starts_at)); }}>Cancel</button>
    </li>
  );
  return (
    <li className="slot-chip">
      <button type="button" className="slot-time" onClick={() => setEditing(true)} title="Change time">{taipeiTime(slot.starts_at)}–{taipeiTime(slot.ends_at)}</button>
      <button type="button" onClick={remove} aria-label={`Remove ${taipeiTime(slot.starts_at)}`}><Trash2 size={12} /></button>
    </li>
  );
}
