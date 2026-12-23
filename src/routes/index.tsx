import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Search, BadgeCheck, CalendarCheck2, ShieldCheck, Star, Scissors } from 'lucide-react';
import { BarberCard, type Barber } from '@/components/BarberCard';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import left from '@/assets/editorial-left.asset.json';
import right from '@/assets/editorial-right.asset.json';
import portrait0 from '@/assets/barber-0.asset.json';
import portrait1 from '@/assets/barber-1.asset.json';
import portrait2 from '@/assets/barber-2.asset.json';
import portrait3 from '@/assets/barber-3.asset.json';
export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>): { q?: string; service?: string } => ({ ...(typeof search['q'] === 'string' ? { q: search['q'] } : {}), ...(typeof search['service'] === 'string' ? { service: search['service'] } : {}) }),
  head: () => ({ meta: [{ title: 'Barberly — Your next great hair day' }, { name: 'description', content: 'Discover talented barbers and hair stylists. Find your people, your style, and your next great hair day with Barberly.' }, { property: 'og:title', content: 'Barberly — Your next great hair day' }, { property: 'og:description', content: 'Good hair starts with the right person. Discover your next favorite barber.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
  component: LandingPage,
});
const barbers: Barber[] = [
  { name: 'Alex Morgan', shop: 'The Modern Chair', location: 'Brooklyn, New York', services: ['Cut', 'Beard'], rating: '4.9', reviews: 128, price: 35, image: portrait0.url },
  { name: 'Sophie Ellis', shop: 'Sunday Hair Studio', location: 'SoHo, New York', services: ['Cut', 'Color', 'Perm'], rating: '4.9', reviews: 96, price: 45, image: portrait1.url },
  { name: 'Marcus Reed', shop: 'Good Company Barbers', location: 'Manhattan, New York', services: ['Cut', 'Beard'], rating: '5.0', reviews: 84, price: 40, image: portrait2.url },
  { name: 'Jamie Park', shop: 'Atelier Hair', location: 'Williamsburg, New York', services: ['Cut', 'Color', 'Perm'], rating: '4.8', reviews: 112, price: 50, image: portrait3.url },
];
const features = [{ Icon: BadgeCheck, label: 'Verified Barbers', text: 'Great hands. Real expertise.' }, { Icon: CalendarCheck2, label: 'Instant Booking', text: 'Your time, beautifully simplified.' }, { Icon: ShieldCheck, label: 'Secure Payment', text: 'A little less to worry about.' }, { Icon: Star, label: 'Top-Rated Styles', text: 'Loved by people like you.' }];
function LandingPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [query, setQuery] = useState(search.q ?? '');
  const [selected, setSelected] = useState<Barber | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  const service = ['Cut', 'Color', 'Perm', 'Beard'].includes(search.service ?? '') ? search.service : 'All';
  const shown = barbers.filter(b => (service === 'All' || b.services.includes(service ?? '')) && (!search.q || `${b.name} ${b.shop} ${b.location} ${b.services.join(' ')}`.toLowerCase().includes(search.q.toLowerCase())));
  function submit(event: FormEvent) { event.preventDefault(); void navigate({ to: '/', search: { ...(query.trim() ? { q: query.trim() } : {}), ...(service !== 'All' ? { service } : {}) } }); document.getElementById('popular')?.scrollIntoView({ behavior: 'smooth' }); }
  return <div className="landing-page">
    <header className="site-header page-width"><Link to="/" className="wordmark">Barberly<span>.</span></Link><form className="nav-search" onSubmit={submit}><Search size={17} /><input aria-label="Search Barberly" placeholder="Search for a barber..." value={query} onChange={e => setQuery(e.target.value)} /></form><Link to="/login" className="dark-button login-button">Login <ArrowUpRightIcon /></Link></header>
    <main><section className="hero page-width">
      <div className="hero-photo hero-photo-left fade-in"><img src={left.url} alt="A fresh textured cut and taper fade" fetchPriority="high" /><div className="photo-caption"><span>THE PERFECT CUT</span><span>Made for you.</span></div></div>
      <div className="hero-center fade-in"><span className="eyebrow"><span className="tiny-star">✳</span> New Look</span><h1>Style with<br />Confident <em>Hair</em></h1><p>Good hair starts with the right person.<br />Find yours. Make it your own.</p><form className="hero-search" onSubmit={submit}><Search size={19} /><input aria-label="Find your stylist or search a style" placeholder="Find your stylist or search a style" value={query} onChange={e => setQuery(e.target.value)} /><button className="search-submit" aria-label="Search featured barbers" disabled={!ready}><ArrowRight size={20} /></button></form><div className="filter-chips" aria-label="Filter by service">{['All', 'Cut', 'Color', 'Perm', 'Beard'].map(item => <button key={item} aria-pressed={service === item} onClick={() => void navigate({ to: '/', search: { ...(search.q ? { q: search.q } : {}), ...(item !== 'All' ? { service: item } : {}) } })}>{item}</button>)}</div><div className="hero-note"><span className="little-line" /> A good hair day is closer than you think.</div></div>
      <div className="hero-photo hero-photo-right fade-in"><img src={right.url} alt="A beautifully styled glossy wavy bob" fetchPriority="high" /><div className="photo-caption"><span>A LITTLE CONFIDENCE</span><span>A whole new you.</span></div></div>
    </section>
    <section className="trust-strip page-width" aria-label="Partner salon showcase"><p>IN GOOD COMPANY</p><div className="partner-logos"><span className="partner-serif">the modern chair</span><span className="partner-sunday">SUNDAY<span>HAIR STUDIO</span></span><span className="partner-company"><Scissors size={18} />GOOD COMPANY</span><span className="partner-atelier">atelier<span>HAIR & CULTURE</span></span><span className="partner-form">FORM<span>STUDIO</span></span></div></section>
    <section className="experience page-width"><div className="section-heading"><span className="eyebrow">THE BARBERLY WAY</span><h2>Best booking experience</h2><p>A fresh look, without the fuss.</p></div><div className="feature-row">{features.map(({ Icon, label, text }) => <div className="feature-cell" key={label}><div className="feature-icon"><Icon size={25} strokeWidth={1.4} /></div><h3>{label}</h3><p>{text}</p></div>)}</div></section>
    <section id="popular" className="popular-section page-width"><div className="popular-heading"><div><span className="eyebrow">GOOD PEOPLE. GREAT HAIR.</span><h2>Popular<span className="heading-dot">.</span></h2></div><p>Your next favorite barber might be right here.</p></div><div className="barber-grid">{shown.map(barber => <BarberCard key={barber.name} barber={barber} onClick={() => setSelected(barber)} />)}</div>{shown.length === 0 && <div className="empty-results"><h3>No featured barbers match your search.</h3><button onClick={() => { setQuery(''); void navigate({ to: '/', search: {} }); }}>Clear search & filters</button></div>}<p className="demo-note">A preview of what’s coming. Featured barbers and partner salons are illustrative.</p></section></main>
    <footer className="site-footer page-width"><Link to="/" className="wordmark">Barberly<span>.</span></Link><p>Good hair. Good people. A little more you.</p><span>© 2026 Barberly</span></footer>
    <Dialog open={!!selected} onOpenChange={open => { if (!open) setSelected(null); }}><DialogContent className="rounded-2xl"><DialogTitle>{selected?.name}</DialogTitle><DialogDescription>Barber profiles and online booking are coming in the next milestone. This is an illustrative featured barber.</DialogDescription><Link to="/login" className="dark-button">Join Barberly <ArrowRight size={16} /></Link></DialogContent></Dialog>
  </div>;
}
function ArrowUpRightIcon() { return <span aria-hidden="true">↗</span>; }
