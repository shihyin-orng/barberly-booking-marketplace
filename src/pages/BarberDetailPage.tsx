import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarCheck, ChevronLeft, ChevronRight, MapPin, Scissors, X } from 'lucide-react';
import { startCheckout } from '@/lib/checkout';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useAuth } from '@/components/AuthProvider';
import { BuyerShell } from '@/components/BuyerShell';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { CATEGORY_LABELS, formatPrice, taipeiTime, type ServiceCategory } from '@/lib/barberly';
import { groupByDate, orderPhotos, validStarts, type Slot } from '@/lib/booking';
import { errMessage } from '@/lib/errors';
import { photoUrl } from '@/pages/BarbersPage';
import { NotFoundPage } from '@/pages/NotFoundPage';

type Barber = Tables<'barbers'>;
type Service = Tables<'services'>;
type Photo = Tables<'barber_photos'>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dayLabel = (day: string) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(`${day}T00:00:00Z`));

export function BarberDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [barber, setBarber] = useState<Barber | null | undefined>(undefined);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [held, setHeld] = useState<Set<string>>(new Set());
  const [role, setRole] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  useDocumentTitle(barber ? `${barber.name} — Barberly` : 'Barber — Barberly');

  const loadSlots = useCallback(async () => {
    const { data: slotRows, error: slotError } = await supabase.from('bookable_slots')
      .select('id, starts_at, ends_at').eq('barber_id', id).gt('starts_at', new Date().toISOString()).order('starts_at');
    if (slotError) { setError('We couldn’t load this barber’s times.'); return; }
    const ids = (slotRows ?? []).map(s => s.id);
    // Availability = anti-join: a slot is free unless a booking_slots row references it.
    const { data: heldRows, error: heldError } = ids.length
      ? await supabase.from('booking_slots').select('slot_id').in('slot_id', ids)
      : { data: [], error: null };
    if (heldError) { setError('We couldn’t load this barber’s times.'); return; }
    setSlots(slotRows ?? []); setHeld(new Set((heldRows ?? []).map(r => r.slot_id)));
  }, [id]);

  useEffect(() => {
    if (!UUID.test(id)) { setBarber(null); return; }
    void (async () => {
      const [b, p, s] = await Promise.all([
        supabase.from('barbers').select('*').eq('id', id).maybeSingle(),
        supabase.from('barber_photos').select('*').eq('barber_id', id),
        supabase.from('services').select('*').eq('barber_id', id).order('price'),
      ]);
      if (b.error || p.error || s.error) { setError('We couldn’t load this barber. Please refresh.'); return; }
      setBarber(b.data); setPhotos(orderPhotos(p.data ?? [])); setServices(s.data ?? []);
      await loadSlots();
    })();
  }, [id, loadSlots]);

  useEffect(() => {
    if (!user) { setRole(null); return; }
    void supabase.from('profiles').select('role').eq('id', user.id).maybeSingle().then(({ data }) => setRole(data?.role ?? null));
  }, [user]);

  function book() {
    if (!user) { navigate(`/login?next=${encodeURIComponent(`/barbers/${id}`)}`); return; }
    setOpen(true);
  }

  if (barber === null) return <NotFoundPage />;
  const free = slots.filter(s => !held.has(s.id));
  const days = groupByDate(free);
  const canBook = role !== 'shop' && role !== 'admin'; // create_booking only accepts customers

  return <BuyerShell>
    <Link to="/barbers" className="back-link"><ArrowLeft size={16} /> All barbers</Link>
    {error && <p className="form-error" role="alert">{error}</p>}
    {barber === undefined && !error && <p role="status">Loading…</p>}
    {barber && <div className="detail-layout">
      <PhotoCarousel photos={photos} name={barber.name} />
      <section className="detail-info">
        <span className="eyebrow">BARBER</span>
        <h1 className="detail-title">{barber.name}</h1>
        {barber.address && <p className="location detail-location"><MapPin size={14} />{barber.address}</p>}
        {barber.intro && <p className="detail-intro">{barber.intro}</p>}
        <button className="dark-button detail-book" onClick={book} disabled={!canBook || services.length === 0}><CalendarCheck size={17} /> Book</button>
        {!canBook && <p className="dash-help">Shop accounts can’t book. Sign in with a customer account to book.</p>}
        {!user && <p className="dash-help">You’ll be asked to sign in before booking.</p>}
      </section>
      <section className="dash-card detail-section">
        <h2>Services</h2>
        {services.length === 0 ? <p className="dash-help">No services yet.</p> : <ul className="service-list">
          {services.map(s => <li key={s.id}><div><strong>{s.name}</strong><small>{CATEGORY_LABELS[s.category as ServiceCategory] ?? s.category} · {s.required_slots} slot{s.required_slots > 1 ? 's' : ''} ({s.required_slots * 30} min)</small></div><span>{formatPrice(s.price)}</span></li>)}
        </ul>}
      </section>
      <section className="dash-card detail-section">
        <h2>Available slots</h2>
        <p className="dash-help">Times are Taipei time (GMT+8). Slots already booked are hidden.</p>
        {days.size === 0 ? <p className="dash-help">No open times right now.</p> : [...days].map(([day, list]) => <div key={day} className="slot-day">
          <h3>{dayLabel(day)}</h3>
          <ul className="slot-chips">{list.map(s => <li key={s.id} className="slot-chip"><span className="slot-time">{taipeiTime(s.starts_at)}</span></li>)}</ul>
        </div>)}
      </section>
    </div>}
    {barber && open && <BookDialog open={open} onOpenChange={setOpen} services={services} slots={slots} held={held}
      onBooked={async () => { await loadSlots(); }}
      onStale={loadSlots} />}
  </BuyerShell>;
}

function PhotoCarousel({ photos, name }: { photos: Photo[]; name: string }) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(false);
  const current = photos[Math.min(index, photos.length - 1)];
  if (!current) return <div className="carousel carousel-empty"><Scissors size={48} strokeWidth={1.1} /><p>No photos yet</p></div>;
  const go = (step: number) => setIndex(i => (i + step + photos.length) % photos.length);
  return <section className="carousel" aria-roledescription="carousel" aria-label={`${name}’s hairstyle photos`}>
    <div className="carousel-main">
      <button className="carousel-image" onClick={() => setZoom(true)} aria-label="Zoom photo"><img src={photoUrl(current.storage_path)} alt={current.caption ?? `${name}’s work, photo ${index + 1}`} /></button>
      {photos.length > 1 && <>
        <button className="carousel-arrow is-prev" onClick={() => go(-1)} aria-label="Previous photo"><ChevronLeft size={20} /></button>
        <button className="carousel-arrow is-next" onClick={() => go(1)} aria-label="Next photo"><ChevronRight size={20} /></button>
      </>}
      <span className="carousel-count">{index + 1} / {photos.length}</span>
    </div>
    {current.caption && <p className="carousel-caption">{current.caption}</p>}
    {photos.length > 1 && <div className="carousel-thumbs">{photos.map((p, i) => <button key={p.id} className={i === index ? 'is-active' : ''} onClick={() => setIndex(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === index}><img src={photoUrl(p.storage_path)} alt="" loading="lazy" /></button>)}</div>}
    <Dialog open={zoom} onOpenChange={setZoom}>
      <DialogContent className="lightbox">
        <DialogTitle className="sr-only">{name} — photo {index + 1}</DialogTitle>
        <DialogDescription className="sr-only">Enlarged hairstyle photo</DialogDescription>
        <img src={photoUrl(current.storage_path)} alt={current.caption ?? `${name}’s work`} />
      </DialogContent>
    </Dialog>
  </section>;
}

function BookDialog({ open, onOpenChange, services, slots, held, onBooked, onStale }: {
  open: boolean; onOpenChange: (open: boolean) => void; services: Service[]; slots: Slot[]; held: Set<string>;
  onBooked: () => Promise<void>; onStale: () => Promise<void>;
}) {
  const [serviceId, setServiceId] = useState('');
  const [day, setDay] = useState('');
  const [startId, setStartId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [createdId, setCreatedId] = useState('');  // booking made but payment page failed → retry payment only
  const service = services.find(s => s.id === serviceId) ?? null;
  const starts = useMemo(() => service ? validStarts(slots, held, service.required_slots) : new Map<string, Slot[]>(), [service, slots, held]);
  const startDays = useMemo(() => groupByDate(slots.filter(s => starts.has(s.id))), [slots, starts]);
  const run = startId ? starts.get(startId) ?? [] : [];
  const runFirst = run[0]; const runLast = run[run.length - 1];
  const runIds = new Set(run.map(s => s.id));
  const freeThatDay = day ? (groupByDate(slots.filter(s => !held.has(s.id))).get(day) ?? []) : [];

  useEffect(() => { if (!open) setCreatedId(''); }, [open]);
  useEffect(() => { setDay(''); setStartId(''); }, [serviceId]);
  useEffect(() => { setStartId(''); }, [day]);
  useEffect(() => { if (startId && !starts.has(startId)) setStartId(''); }, [starts, startId]);

  async function confirm() {
    if (createdId) {  // the time is already held; only retry the payment page
      setBusy(true); setError('');
      const payError = await startCheckout(createdId);
      if (payError) { setBusy(false); setError(`${payError.message} ${payError.retry ? 'Your time is held — you can also pay from My bookings.' : 'See My bookings for its status.'}`); }
      return;
    }
    if (!service || !startId) return;
    setBusy(true); setError('');
    const { data: bookingId, error: rpcError } = await supabase.rpc('create_booking', { p_service_id: service.id, p_start_slot_id: startId });
    if (rpcError || !bookingId) { setBusy(false); setError(errMessage(rpcError, 'We couldn’t complete the booking.')); await onStale(); return; }
    // The booking now holds the time as pending_payment; Stripe's hosted page takes the payment.
    const payError = await startCheckout(bookingId);
    if (payError) { setCreatedId(bookingId); setBusy(false); setError(`${payError.message} ${payError.retry ? 'Your time is held — try again, or pay from My bookings.' : 'See My bookings for its status.'}`); await onBooked(); }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="book-dialog">
      <DialogTitle className="book-title">Book a time</DialogTitle>
      <DialogDescription className="dash-help">Pick a service, a day, then a start time. Times are Taipei time (GMT+8).</DialogDescription>
      <fieldset className="book-step"><legend>1. Service</legend>
        <div className="book-options">{services.map(s => <button key={s.id} type="button" aria-pressed={s.id === serviceId} onClick={() => setServiceId(s.id)}><strong>{s.name}</strong><small>{formatPrice(s.price)} · {s.required_slots * 30} min</small></button>)}</div>
      </fieldset>
      {service && <fieldset className="book-step"><legend>2. Day</legend>
        {startDays.size === 0 ? <p className="dash-help">No day has {service.required_slots} back-to-back free slots for this service.</p>
          : <div className="book-options book-days">{[...startDays.keys()].map(d => <button key={d} type="button" aria-pressed={d === day} onClick={() => setDay(d)}>{dayLabel(d)}</button>)}</div>}
      </fieldset>}
      {service && day && <fieldset className="book-step"><legend>3. Start time</legend>
        {service.required_slots > 1 && <p className="dash-help">This service uses {service.required_slots} back-to-back slots. Only start times with enough free slots after them are shown.</p>}
        <ul className="slot-chips book-slots">{freeThatDay.map(s => {
          const isStart = starts.has(s.id);
          return <li key={s.id}><button type="button" disabled={!isStart} onClick={() => setStartId(s.id)}
            className={`slot-pick${s.id === startId ? ' is-start' : ''}${runIds.has(s.id) ? ' is-in-run' : ''}`}
            title={isStart ? undefined : 'Can’t start here — not enough free slots after it'}>
            {taipeiTime(s.starts_at)}{!isStart && <span className="sr-only"> (can’t start here — not enough free slots)</span>}
          </button></li>;
        })}</ul>
        {freeThatDay.some(s => !starts.has(s.id)) && <p className="dash-help">Faded times can’t be a start time — there aren’t enough free slots after them.</p>}
      </fieldset>}
      {service && <div className="book-summary">
        <span>Price</span><strong>{formatPrice(service.price)}</strong>
        {runFirst && runLast && <p>Your booking: {taipeiTime(runFirst.starts_at)}–{taipeiTime(runLast.ends_at)} ({run.length} slot{run.length > 1 ? 's' : ''} in a row)</p>}
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dash-actions">
        <button className="dark-button" onClick={confirm} disabled={(!createdId && (!service || !startId)) || busy}>{busy ? 'Opening payment…' : createdId ? 'Retry payment' : 'Confirm & Pay'}</button>
        <button className="outline-button" onClick={() => onOpenChange(false)} disabled={busy}><X size={15} />Cancel</button>
      </div>
    </DialogContent>
  </Dialog>;
}
