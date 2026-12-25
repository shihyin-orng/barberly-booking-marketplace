import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { signOutTo } from '@/hooks/use-profile';

export function LoadingScreen() {
  return <main className="loading-page"><span className="wordmark">Barberly.</span><p role="status">Getting things ready…</p></main>;
}

/** Header + nav shared by the shop dashboard pages. */
export function ShopShell({ email, shopName, children }: { email: string; shopName?: string | null; children: ReactNode }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function signOut() {
    setBusy(true);
    const message = await signOutTo(navigate);
    if (message) { setError(message); setBusy(false); }
  }
  return (
    <div className="shell-page">
      <header className="shell-header page-width">
        <Link to="/shop" className="wordmark">Barberly<span>.</span></Link>
        <nav className="dash-nav" aria-label="Shop">
          <NavLink to="/shop" end>Shop</NavLink>
          <NavLink to="/shop/bookings">Schedule &amp; Services</NavLink>
        </nav>
        <div className="shell-account">
          <div className="account-greeting"><span>{shopName || email}</span><span className="role-tag">shop</span></div>
          <button className="outline-button" onClick={signOut} disabled={busy}><LogOut size={15} />{busy ? 'Signing out…' : 'Sign Out'}</button>
        </div>
      </header>
      <main className="dash-main page-width">
        {error && <p className="form-error" role="alert">{error}</p>}
        {children}
      </main>
      <footer className="shell-footer">© 2026 Barberly</footer>
    </div>
  );
}
