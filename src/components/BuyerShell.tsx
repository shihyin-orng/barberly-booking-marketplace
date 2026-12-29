import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { Toaster } from '@/components/ui/sonner';
import { useAuth } from '@/components/AuthProvider';
import { signOutTo } from '@/hooks/use-profile';
import { supabase } from '@/integrations/supabase/client';

/** Header + nav for the customer side. Public pages work signed out too. */
export function BuyerShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Only decides whether the Payouts link shows; access itself is enforced by RLS and the admin RPCs.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let active = true;
    setIsAdmin(false);
    if (user) void supabase.from('profiles').select('role').eq('id', user.id).maybeSingle().then(({ data }) => { if (active) setIsAdmin(data?.role === 'admin'); });
    return () => { active = false; };
  }, [user]);
  async function signOut() {
    setBusy(true);
    const message = await signOutTo(navigate);
    if (message) { setError(message); setBusy(false); }
  }
  const next = encodeURIComponent(location.pathname);
  return (
    <div className="shell-page">
      <header className="shell-header page-width">
        <Link to="/" className="wordmark">Barberly<span>.</span></Link>
        <nav className="dash-nav" aria-label="Customer">
          <NavLink to="/barbers" end>Barbers</NavLink>
          {isAdmin ? <NavLink to="/admin/payouts">Payouts</NavLink> : <NavLink to="/bookings">My bookings</NavLink>}
        </nav>
        <div className="shell-account">
          {user
            ? <><div className="account-greeting"><span>{user.email}</span></div><button className="outline-button" onClick={signOut} disabled={busy}><LogOut size={15} />{busy ? 'Signing out…' : 'Sign Out'}</button></>
            : <Link className="dark-button login-button" to={`/login?next=${next}`}>Sign in</Link>}
        </div>
      </header>
      <main className="dash-main page-width">
        {error && <p className="form-error" role="alert">{error}</p>}
        {children}
      </main>
      <footer className="shell-footer">© 2026 Barberly</footer>
      <Toaster position="top-center" />
    </div>
  );
}
