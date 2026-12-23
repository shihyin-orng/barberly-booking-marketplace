import { ArrowUpRight, MapPin, Star } from 'lucide-react';
export type Barber = { name: string; shop: string; location: string; services: string[]; rating: string; reviews: number; price: number; image: string };
export function BarberCard({ barber, onClick }: { barber: Barber; onClick: () => void }) {
  return <button className="barber-card" onClick={onClick} aria-label={`View ${barber.name}`}>
    <div className="barber-photo"><img src={barber.image} alt={`${barber.name}, featured barber`} loading="lazy" /><span className="popular-badge">Popular</span><span className="card-arrow"><ArrowUpRight size={17} /></span></div>
    <div className="barber-info"><h3>{barber.name}</h3><p className="shop-name">{barber.shop}</p><p className="location"><MapPin size={12} />{barber.location}</p><div className="service-chips">{barber.services.map(service => <span key={service}>{service}</span>)}</div><div className="card-bottom"><span className="rating"><Star size={13} fill="currentColor" /> <strong>{barber.rating}</strong> <span>({barber.reviews})</span></span><span className="price">from <strong>${barber.price}</strong></span></div></div>
  </button>;
}
