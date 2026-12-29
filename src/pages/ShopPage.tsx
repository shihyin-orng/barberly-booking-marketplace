import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ImagePlus, Plus, Sparkles, Star, Trash2 } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useProfile, type Profile } from '@/hooks/use-profile';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { MAX_PHOTO_BYTES, photoPath } from '@/lib/barberly';
import { MAX_AI_PHOTOS, requestAiDraft, type AiDraft } from '@/lib/ai-draft';
import { AiDraftDialog } from '@/components/AiDraftDialog';
import { LoadingScreen, ShopShell } from '@/components/ShopShell';

type Barber = Tables<'barbers'>;
type Photo = Tables<'barber_photos'>;
const BUCKET = 'barber-photos';

function payoutComplete(p: Profile | null) {
  return Boolean(p?.display_name?.trim() && p.bank_account_name?.trim() && p.bank_account_number?.trim());
}

export function ShopPage() {
  useDocumentTitle('Your shop — Barberly');
  const { user, profile, role, ready, error: loadError, setProfile } = useProfile();
  const navigate = useNavigate();
  useEffect(() => { if (ready && profile && role !== 'shop') navigate('/barbers', { replace: true }); }, [ready, profile, role, navigate]);
  if (!ready || !user || !profile || role !== 'shop') return <LoadingScreen />;
  const onboarded = payoutComplete(profile);
  return (
    <ShopShell email={user.email ?? ''} shopName={profile.display_name}>
      <section className="dash-intro">
        <span className="eyebrow">YOUR SHOP</span>
        <h1>{profile.display_name || 'Set up your shop'}</h1>
        <p>{onboarded ? 'Add your barbers and their work, then publish services and times.' : 'Start with your shop name and payout details.'}</p>
        {loadError && <p className="form-error" role="alert">{loadError}</p>}
      </section>
      <PayoutSettings profile={profile} onSaved={setProfile} />
      {onboarded
        ? <BarbersManager shopId={user.id} />
        : <section className="dash-card dash-locked"><h2>Barbers</h2><p>Save your payout settings first — then you can add barbers.</p></section>}
    </ShopShell>
  );
}

function PayoutSettings({ profile, onSaved }: { profile: Profile; onSaved: (p: Profile) => void }) {
  const [form, setForm] = useState({ display_name: profile.display_name ?? '', bank_account_name: profile.bank_account_name ?? '', bank_account_number: profile.bank_account_number ?? '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    const values = { display_name: form.display_name.trim(), bank_account_name: form.bank_account_name.trim(), bank_account_number: form.bank_account_number.trim() };
    if (!values.display_name || !values.bank_account_name || !values.bank_account_number) { setError('All three fields are required.'); return; }
    setBusy(true);
    const { data, error: saveError } = await supabase.from('profiles').update(values).eq('id', profile.id).select('*').single();
    setBusy(false);
    if (saveError || !data) { setError('Saving failed. Please try again.'); return; }
    onSaved(data); setNotice('Payout settings saved.');
  }
  const field = (key: keyof typeof form, label: string, placeholder: string) => (
    <div><label className="field-label" htmlFor={key}>{label}</label><input id={key} className="auth-input" value={form[key]} placeholder={placeholder} required onChange={e => setForm({ ...form, [key]: e.target.value })} /></div>
  );
  return (
    <section className="dash-card">
      <h2>Payout settings</h2>
      <p className="dash-help">Where Barberly sends your earnings. Use test data for now — this is a demo.</p>
      <form onSubmit={save} className="dash-form-grid">
        {field('display_name', 'Shop name', 'e.g. Bob’s Barbershop')}
        {field('bank_account_name', 'Bank account name', 'Account holder name')}
        {field('bank_account_number', 'Bank account number', 'Test number only')}
        <div className="dash-actions"><button className="dark-button" disabled={busy}>{busy ? 'Saving…' : 'Save payout settings'}</button></div>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-notice" role="status">{notice}</p>}
    </section>
  );
}

function BarbersManager({ shopId }: { shopId: string }) {
  const [barbers, setBarbers] = useState<Barber[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase.from('barbers').select('*').eq('shop_id', shopId).order('created_at');
    if (loadError) setError('We couldn’t load your barbers.'); else setBarbers(data);
  }, [shopId]);
  useEffect(() => { void load(); }, [load]);
  return (
    <section className="dash-card">
      <div className="dash-card-head">
        <h2>Barbers</h2>
        {barbers && barbers.length > 0 && <Link to="/shop/bookings" className="outline-button">Go to Schedule &amp; Services <ArrowRight size={14} /></Link>}
      </div>
      <p className="dash-help">A shop can have as many barbers as it needs. Each one gets a profile and a portfolio.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {barbers === null ? <p role="status">Loading…</p> : barbers.map(b => <BarberCard key={b.id} barber={b} onChanged={load} />)}
      <AddBarber shopId={shopId} onAdded={load} />
    </section>
  );
}

function BarberFields({ value, onChange }: { value: { name: string; intro: string; address: string }; onChange: (v: { name: string; intro: string; address: string }) => void }) {
  return (
    <div className="dash-form-grid">
      <div><label className="field-label">Name</label><input className="auth-input" value={value.name} required onChange={e => onChange({ ...value, name: e.target.value })} placeholder="Barber name" /></div>
      <div><label className="field-label">Address</label><input className="auth-input" value={value.address} onChange={e => onChange({ ...value, address: e.target.value })} placeholder="Where customers find them" /></div>
      <div className="dash-span"><label className="field-label">Intro</label><textarea className="auth-input" rows={3} value={value.intro} onChange={e => onChange({ ...value, intro: e.target.value })} placeholder="Experience, specialties…" /></div>
    </div>
  );
}

function AddBarber({ shopId, onAdded }: { shopId: string; onAdded: () => Promise<void> }) {
  const empty = { name: '', intro: '', address: '' };
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function add(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!form.name.trim()) { setError('Name is required.'); return; }
    setBusy(true);
    const { error: addError } = await supabase.from('barbers').insert({ shop_id: shopId, name: form.name.trim(), intro: form.intro.trim() || null, address: form.address.trim() || null });
    setBusy(false);
    if (addError) { setError('Adding the barber failed. Please try again.'); return; }
    setForm(empty); setOpen(false); await onAdded();
  }
  if (!open) return <button className="outline-button dash-add" onClick={() => setOpen(true)}><Plus size={14} /> Add a barber</button>;
  return (
    <form className="dash-subcard" onSubmit={add}>
      <h3>New barber</h3>
      <BarberFields value={form} onChange={setForm} />
      <div className="dash-actions"><button className="dark-button" disabled={busy}>{busy ? 'Adding…' : 'Add barber'}</button><button type="button" className="outline-button" onClick={() => { setOpen(false); setForm(empty); }}>Cancel</button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  );
}

function BarberCard({ barber, onChanged }: { barber: Barber; onChanged: () => Promise<void> }) {
  const [form, setForm] = useState({ name: barber.name, intro: barber.intro ?? '', address: barber.address ?? '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('');
    if (!form.name.trim()) { setError('Name is required.'); return; }
    setBusy(true);
    const { error: saveError } = await supabase.from('barbers').update({ name: form.name.trim(), intro: form.intro.trim() || null, address: form.address.trim() || null }).eq('id', barber.id);
    setBusy(false);
    if (saveError) { setError('Saving failed. Please try again.'); return; }
    setNotice('Saved.'); await onChanged();
  }
  async function remove() {
    if (!window.confirm(`Delete ${barber.name}? Their services, times and photos are removed too.`)) return;
    setBusy(true); setError('');
    const { data: photos } = await supabase.from('barber_photos').select('storage_path').eq('barber_id', barber.id);
    if (photos && photos.length) {
      const { error: storageError } = await supabase.storage.from(BUCKET).remove(photos.map(p => p.storage_path));
      if (storageError) { setBusy(false); setError('Removing photos failed. Please try again.'); return; }
    }
    const { error: deleteError } = await supabase.from('barbers').delete().eq('id', barber.id);
    setBusy(false);
    if (deleteError) { setError('Deleting failed. Please try again.'); return; }
    await onChanged();
  }
  return (
    <article className="dash-subcard">
      <form onSubmit={save}>
        <BarberFields value={form} onChange={setForm} />
        <div className="dash-actions">
          <button className="dark-button" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className="outline-button" onClick={remove} disabled={busy}><Trash2 size={14} /> Delete barber</button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="form-notice" role="status">{notice}</p>}
      </form>
      <PhotoManager barberId={barber.id} onIntro={intro => setForm(f => ({ ...f, intro }))} />
    </article>
  );
}

function PhotoManager({ barberId, onIntro }: { barberId: string; onIntro: (intro: string) => void }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [picked, setPicked] = useState<string[]>([]); // photos the AI may read; not saved anywhere
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState<AiDraft | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase.from('barber_photos').select('*').eq('barber_id', barberId).order('sort_order').order('created_at');
    if (loadError) setError('We couldn’t load photos.'); else setPhotos(data);
  }, [barberId]);
  useEffect(() => { void load(); }, [load]);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length) return;
    setBusy(true); setError(''); setNotice('');
    let order = photos.length;
    const problems: string[] = [];
    for (const file of files) {
      const path = photoPath(barberId, file.name);
      if (!path || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { problems.push(`${file.name}: use JPG, PNG or WebP`); continue; }
      if (file.size > MAX_PHOTO_BYTES) { problems.push(`${file.name}: over 5 MB`); continue; }
      const { error: upError } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (upError) { problems.push(`${file.name}: upload failed`); continue; }
      const { error: rowError } = await supabase.from('barber_photos').insert({ barber_id: barberId, storage_path: path, sort_order: order++ });
      if (rowError) { await supabase.storage.from(BUCKET).remove([path]); problems.push(`${file.name}: saving failed`); }
    }
    setBusy(false);
    if (problems.length) setError(problems.join(' · '));
    await load();
  }
  async function toggleFeatured(photo: Photo) {
    setError(''); setNotice('');
    const { error: updateError } = await supabase.from('barber_photos').update({ is_featured: !photo.is_featured }).eq('id', photo.id);
    if (updateError) setError('Updating failed.'); else await load();
  }
  async function remove(photo: Photo) {
    if (!window.confirm('Delete this photo?')) return;
    setError(''); setNotice('');
    const { error: storageError } = await supabase.storage.from(BUCKET).remove([photo.storage_path]);
    if (storageError) { setError('Deleting the file failed.'); return; }
    const { error: rowError } = await supabase.from('barber_photos').delete().eq('id', photo.id);
    if (rowError) setError('Deleting failed.'); else await load();
  }
  const urlOf = (photo: Photo) => supabase.storage.from(BUCKET).getPublicUrl(photo.storage_path).data.publicUrl;
  const chosen = photos.filter(p => picked.includes(p.id)); // a deleted photo drops out
  async function write() {
    setWriting(true); setError(''); setNotice('');
    const result = await requestAiDraft(barberId, chosen.map(p => p.id));
    setWriting(false);
    if ('error' in result) setError(result.error); else setDraft(result.draft);
  }
  async function applied(intro: string) {
    setDraft(null); setPicked([]); onIntro(intro);
    await load(); setNotice('Applied. Customers can see it now.');
  }
  return (
    <div className="photo-manager">
      <div className="dash-card-head"><h3>Hairstyle photos</h3>
        <label className={`outline-button${busy ? ' is-busy' : ''}`}><ImagePlus size={14} />{busy ? 'Uploading…' : 'Upload photos'}<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={upload} disabled={busy} /></label>
      </div>
      {photos.length === 0 ? <p className="dash-help">No photos yet. Show customers your best work (JPG, PNG or WebP, up to 5 MB).</p> : (
        <ul className="photo-grid">
          {photos.map(photo => (
            <li key={photo.id} className={photo.is_featured ? 'is-featured' : ''}>
              <img src={urlOf(photo)} alt={photo.caption ?? 'Hairstyle photo'} loading="lazy" />
              <div className="photo-tools">
                <button type="button" onClick={() => toggleFeatured(photo)} aria-pressed={photo.is_featured} title={photo.is_featured ? 'Unfeature' : 'Feature'}><Star size={14} fill={photo.is_featured ? 'currentColor' : 'none'} />{photo.is_featured ? 'Featured' : 'Feature'}</button>
                <label title="Let the AI read this photo"><input type="checkbox" checked={picked.includes(photo.id)} disabled={writing || (chosen.length >= MAX_AI_PHOTOS && !picked.includes(photo.id))} onChange={e => setPicked(e.target.checked ? [...chosen.map(p => p.id), photo.id] : picked.filter(id => id !== photo.id))} />AI</label>
                <button type="button" onClick={() => remove(photo)} disabled={writing} aria-label="Delete photo"><Trash2 size={14} /></button>
              </div>
              {photo.caption && <p className="photo-note">{photo.caption}</p>}
            </li>
          ))}
        </ul>
      )}
      {photos.length > 0 && <div className="dash-actions">
        <button type="button" className="dark-button" onClick={write} disabled={writing || chosen.length === 0}><Sparkles size={14} />{writing ? 'Writing… (up to a minute)' : 'Write with AI'}</button>
        <p className="dash-help">Tick “AI” on up to {MAX_AI_PHOTOS} photos. They are sent to OpenAI, which drafts the intro and captions for you to check.</p>
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-notice" role="status">{notice}</p>}
      {draft && <AiDraftDialog barberId={barberId} draft={draft} photoUrls={new Map(photos.map(p => [p.id, urlOf(p)]))} onApplied={applied} onClose={() => { setDraft(null); void load(); }} />}
    </div>
  );
}
