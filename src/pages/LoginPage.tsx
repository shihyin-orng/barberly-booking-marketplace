import { Link } from 'react-router-dom';
import { useAppNavigate } from '@/lib/navigation';
import { useDocumentTitle } from '@/hooks/use-document-title';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Scissors } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/components/AuthProvider';
import { accountRole, homeFor, signUpOptions, type SignUpRole } from '@/lib/barberly';
import { safeNext } from '@/lib/booking';
export function LoginPage() {
  useDocumentTitle('Sign in or join — Barberly');
  const navigate = useAppNavigate();
  const { user, loading } = useAuth();
  const [mode, setMode] = useState('signin');
  const [role, setRole] = useState<SignUpRole>('customer');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // Post-login redirect branches on profiles.role: shop → /shop, admin → /admin/payouts, customer → /barbers.
  async function goHome(userId: string, replace = false) {
    const { data } = await supabase.from('profiles').select('role').eq('id', userId).maybeSingle();
    const home = homeFor(accountRole(data?.role));
    // Customers return to the page that sent them here (e.g. Book on /barbers/:id); shops always go to /shop.
    const next = home === '/barbers' ? safeNext(new URLSearchParams(window.location.search).get('next')) : null;
    await navigate({ to: next ?? home, replace });
  }
  useEffect(() => { if (!loading && user && !busy) void goHome(user.id, true); }, [user, loading]); // eslint-disable-line react-hooks/exhaustive-deps
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      if (mode === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({ email: email.trim(), password, options: signUpOptions(role, window.location.origin) });
        if (authError) throw authError;
        if (data.session && data.user) await goHome(data.user.id);
        else setNotice('Check your email to confirm your account before signing in.');
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
        await goHome(data.user.id);
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'We couldn’t sign you in. Please try again.'); }
    finally { setBusy(false); }
  }
  return <div className="auth-page"><aside className="auth-editorial"><img src="/images/barberly-editorial-left.jpg" alt="Fresh hair, a fresh start" fetchPriority="high" /><Link to="/" className="wordmark">Barberly<span>.</span></Link><div className="auth-editorial-copy"><span className="eyebrow">GOOD HAIR. GREAT COMPANY.</span><h2>A little change.<br />A lot of confidence.</h2><p>Your next chapter looks good on you.</p></div></aside><main className="auth-main"><Link to="/" className="back-link"><ArrowLeft size={16} /> Back to Barberly</Link><div className="auth-form-wrap"><div className="auth-symbol"><Scissors size={26} strokeWidth={1.4} /></div><span className="eyebrow">YOUR GOOD HAIR DAYS START HERE</span><h1>{mode === 'signup' ? 'Make yourself at home.' : 'Welcome back.'}</h1><p className="auth-intro">{mode === 'signup' ? 'Find your people. Or be someone’s favorite barber.' : 'A fresh look is just around the corner.'}</p><Tabs value={mode} onValueChange={value => { setMode(value); setError(''); setNotice(''); }}><TabsList className="auth-tabs" aria-label="Account action"><TabsTrigger value="signin">Sign In</TabsTrigger><TabsTrigger value="signup">Sign Up</TabsTrigger></TabsList></Tabs><form onSubmit={submit}>{mode === 'signup' && <div className="role-selector"><label>I’m joining as a</label><Tabs value={role} onValueChange={value => setRole(value === 'shop' ? 'shop' : 'customer')}><TabsList className="auth-tabs role-tabs" aria-label="Account role"><TabsTrigger value="customer">Customer</TabsTrigger><TabsTrigger value="shop">Barber</TabsTrigger></TabsList></Tabs></div>}<label className="field-label" htmlFor="email">Email address</label><input id="email" className="auth-input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required /><label className="field-label" htmlFor="password">Password</label><div className="password-field"><input id="password" className="auth-input" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder={mode === 'signup' ? 'Create a password' : 'Enter your password'} minLength={mode === 'signup' ? 6 : 1} value={password} onChange={e => setPassword(e.target.value)} required /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>{mode === 'signup' && <p className="password-help">At least 6 characters. Make it uniquely yours.</p>}{error && <p role="alert" className="form-error">{error}</p>}{notice && <p role="status" className="form-notice">{notice}</p>}<button className="dark-button auth-submit" disabled={busy || loading}>{busy ? 'One moment…' : mode === 'signup' ? 'Create account' : 'Sign in'} <ArrowRight size={17} /></button></form><p className="auth-bottom">{mode === 'signup' ? 'Already part of the community?' : 'New to Barberly?'} <button onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError(''); setNotice(''); }}>{mode === 'signup' ? 'Sign in' : 'Join us'}</button></p></div><p className="auth-copyright">© 2026 Barberly</p></main></div>;
}
