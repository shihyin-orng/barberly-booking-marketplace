import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { ArrowRight, LogOut, Scissors, Sparkles } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { supabase } from '@/integrations/supabase/client';
import { accountRole, roleMessages } from '@/lib/barberly';
export const Route = createFileRoute('/barbers')({
  head: () => ({ meta: [{ title: 'Your Barberly — Coming soon' }, { name: 'description', content: 'Your Barberly account. Barber discovery and the barber dashboard are coming soon.' }, { property: 'og:title', content: 'Your Barberly' }, { property: 'og:description', content: 'Your next chapter starts here.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }, { name: 'robots', content: 'noindex' }] }),
  component: BarbersPage,
});
function BarbersPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    let active = true;
    if (!loading && !user) void navigate({ to: '/login', replace: true });
    if (user) {
      supabase.auth.getUser().then(({ data, error: authError }) => {
        if (!active) return;
        if (authError || !data.user) void navigate({ to: '/login', replace: true });
        else setVerified(true);
      });
    }
    return () => { active = false; };
  }, [user, loading, navigate]);
  async function signOut() {
    setBusy(true); setError('');
    const { error: authError } = await supabase.auth.signOut();
    if (authError) { setError('Sign out failed. Please try again.'); setBusy(false); }
    else await navigate({ to: '/login', replace: true });
  }
  if (loading || !user || !verified) return <main className="loading-page"><span className="wordmark">Barberly.</span><p role="status">Getting things ready…</p></main>;
  const role = accountRole(user.user_metadata);
  const message = roleMessages[role];
  return <div className="shell-page"><header className="shell-header page-width"><Link to="/" className="wordmark">Barberly<span>.</span></Link><div className="shell-account"><div className="account-greeting"><span>Hi {user.email}</span>{role === 'shop' && <span className="role-tag">barber</span>}</div><button className="outline-button" onClick={signOut} disabled={busy}><LogOut size={15} />{busy ? 'Signing out…' : 'Sign Out'}</button></div></header><main className="shell-body"><div className="shell-illustration"><Scissors size={45} strokeWidth={1.1} /><Sparkles className="shell-sparkle" size={22} strokeWidth={1.2} /></div><span className="eyebrow">THIS IS JUST THE BEGINNING</span><h1>{message.heading}</h1><p className="shell-description">{message.english}</p><p className="shell-chinese" lang="zh-Hant">{message.chinese}</p><span className="coming-soon"><span /> COMING SOON</span><Link to="/" className="text-link">Explore Barberly <ArrowRight size={16} /></Link>{error && <p className="form-error" role="alert">{error}</p>}</main><footer className="shell-footer">© 2026 Barberly</footer></div>;
}
