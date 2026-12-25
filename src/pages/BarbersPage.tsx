import { Link, useNavigate } from 'react-router-dom';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useEffect, useState } from 'react';
import { ArrowRight, LogOut, Scissors, Sparkles, Store } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { roleMessages } from '@/lib/barberly';
import { signOutTo, useProfile } from '@/hooks/use-profile';
import { LoadingScreen } from '@/components/ShopShell';

export function BarbersPage() {
  useDocumentTitle('Your Barberly — Coming soon');
  const { user, profile, role, ready, error: loadError } = useProfile();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [upgrading, setUpgrading] = useState(false);

  // Shops live in their dashboard; this page is the customer landing.
  useEffect(() => { if (ready && profile && role === 'shop') navigate('/shop', { replace: true }); }, [ready, profile, role, navigate]);

  async function signOut() {
    setBusy(true); setError('');
    const message = await signOutTo(navigate);
    if (message) { setError(message); setBusy(false); }
  }
  async function becomeShop() {
    setUpgrading(true); setError('');
    const { data, error: rpcError } = await supabase.rpc('become_shop');
    if (rpcError || data !== 'shop') { setError('We couldn’t open your shop. Please try again.'); setUpgrading(false); return; }
    navigate('/shop', { replace: true });
  }

  if (!ready || !user || role === 'shop') return <LoadingScreen />;
  const message = roleMessages.customer;
  return <div className="shell-page"><header className="shell-header page-width"><Link to="/" className="wordmark">Barberly<span>.</span></Link><div className="shell-account"><div className="account-greeting"><span>Hi {user.email}</span></div><button className="outline-button" onClick={signOut} disabled={busy}><LogOut size={15} />{busy ? 'Signing out…' : 'Sign Out'}</button></div></header><main className="shell-body"><div className="shell-illustration"><Scissors size={45} strokeWidth={1.1} /><Sparkles className="shell-sparkle" size={22} strokeWidth={1.2} /></div><span className="eyebrow">THIS IS JUST THE BEGINNING</span><h1>{message.heading}</h1><p className="shell-description">{message.english}</p><p className="shell-chinese" lang="zh-Hant">{message.chinese}</p><span className="coming-soon"><span /> COMING SOON</span><div className="become-shop"><p>Cut hair for a living? Open your own shop on Barberly.</p><button className="dark-button" onClick={becomeShop} disabled={upgrading || !profile}><Store size={16} />{upgrading ? 'Opening your shop…' : 'Become a shop'}</button></div><Link to="/" className="text-link">Explore Barberly <ArrowRight size={16} /></Link>{(error || loadError) && <p className="form-error" role="alert">{error || loadError}</p>}</main><footer className="shell-footer">© 2026 Barberly</footer></div>;
}
