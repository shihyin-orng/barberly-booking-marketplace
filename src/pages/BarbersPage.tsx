import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, MapPin, Scissors, Search } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useAuth } from '@/components/AuthProvider';
import { BuyerShell } from '@/components/BuyerShell';
import { supabase } from '@/integrations/supabase/client';
import { CATEGORY_LABELS, SERVICE_CATEGORIES, formatPrice, type ServiceCategory } from '@/lib/barberly';
import { repPhoto } from '@/lib/booking';

export const PHOTO_BUCKET = 'barber-photos';
export function photoUrl(path: string) {
  return supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}

type BrowseBarber = {
  id: string; name: string; intro: string | null; address: string | null;
  services: { category: string; price: number }[];
  barber_photos: { storage_path: string; is_featured: boolean; sort_order: number; created_at: string }[];
};

/** Public marketplace grid of every barber (signed in or not). */
export function BarbersPage() {
  useDocumentTitle('Find a barber — Barberly');
  const { user } = useAuth();
  const navigate = useNavigate();
  const [barbers, setBarbers] = useState<BrowseBarber[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ServiceCategory | 'all'>('all');

  // Shops live in their dashboard.
  useEffect(() => {
    if (!user) return;
    void supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
      .then(({ data }) => { if (data?.role === 'shop') navigate('/shop', { replace: true }); });
  }, [user, navigate]);

  useEffect(() => {
    void supabase.from('barbers')
      .select('id, name, intro, address, services(category, price), barber_photos(storage_path, is_featured, sort_order, created_at)')
      .order('created_at')
      .then(({ data, error: loadError }) => {
        if (loadError) setError('We couldn’t load barbers. Please refresh.');
        else setBarbers((data ?? []) as BrowseBarber[]);
      });
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (barbers ?? []).filter(b =>
      (!q || b.name.toLowerCase().includes(q) || (b.address ?? '').toLowerCase().includes(q)) &&
      (category === 'all' || b.services.some(s => s.category === category)));
  }, [barbers, query, category]);

  return <BuyerShell>
    <section className="dash-intro">
      <span className="eyebrow">GOOD PEOPLE. GREAT HAIR.</span>
      <h1>Find your barber.</h1>
      <p>Browse every barber on Barberly, see their work, then book a time.</p>
    </section>
    <div className="browse-tools">
      <label className="browse-search"><Search size={17} /><input aria-label="Search by name or address" placeholder="Search by name or address" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div className="filter-chips browse-chips" aria-label="Filter by service">
        <button aria-pressed={category === 'all'} onClick={() => setCategory('all')}>All</button>
        {SERVICE_CATEGORIES.map(c => <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{CATEGORY_LABELS[c]}</button>)}
      </div>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {barbers === null && !error && <p role="status">Loading barbers…</p>}
    {barbers !== null && <div className="barber-grid">
      {shown.map(b => {
        const photo = repPhoto(b.barber_photos);
        const from = b.services.length ? Math.min(...b.services.map(s => s.price)) : null;
        const cats = [...new Set(b.services.map(s => s.category))] as ServiceCategory[];
        return <Link key={b.id} to={`/barbers/${b.id}`} className="barber-card" aria-label={`View ${b.name}`}>
          <div className="barber-photo">
            {photo ? <img src={photoUrl(photo.storage_path)} alt={`${b.name}’s work`} loading="lazy" /> : <div className="photo-placeholder"><Scissors size={36} strokeWidth={1.2} /></div>}
            <span className="card-arrow"><ArrowUpRight size={17} /></span>
          </div>
          <div className="barber-info">
            <h3>{b.name}</h3>
            {b.intro && <p className="shop-name card-intro">{b.intro}</p>}
            {b.address && <p className="location"><MapPin size={12} />{b.address}</p>}
            <div className="service-chips">{cats.map(c => <span key={c}>{CATEGORY_LABELS[c] ?? c}</span>)}</div>
            <div className="card-bottom"><span className="price">{from !== null ? <>from <strong>{formatPrice(from)}</strong></> : 'No services yet'}</span></div>
          </div>
        </Link>;
      })}
    </div>}
    {barbers !== null && shown.length === 0 && <div className="empty-results"><h3>No barbers match your search.</h3><button onClick={() => { setQuery(''); setCategory('all'); }}>Clear search & filters</button></div>}
  </BuyerShell>;
}
