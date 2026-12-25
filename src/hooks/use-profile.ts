import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/components/AuthProvider';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { accountRole } from '@/lib/barberly';

export type Profile = Tables<'profiles'>;

/**
 * Signed-in page guard + the caller's own profiles row (the role comes from profiles.role).
 * Redirects to /login when there is no verified session.
 */
export function useProfile() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    if (!user) return null;
    const { data, error: loadError } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (loadError || !data) { setError('We couldn’t load your account. Please refresh.'); return null; }
    setError(''); setProfile(data);
    return data;
  }, [user]);

  useEffect(() => {
    let active = true;
    if (!loading && !user) { navigate('/login', { replace: true }); return; }
    if (!user) return;
    supabase.auth.getUser().then(async ({ data, error: authError }) => {
      if (!active) return;
      if (authError || !data.user) { navigate('/login', { replace: true }); return; }
      await reload();
      if (active) setReady(true);
    });
    return () => { active = false; };
  }, [user, loading, navigate, reload]);

  return { user, profile, role: accountRole(profile?.role), ready, error, reload, setProfile };
}

export async function signOutTo(navigate: (to: string, opts?: { replace?: boolean }) => void) {
  const { error } = await supabase.auth.signOut();
  if (error) return 'Sign out failed. Please try again.';
  navigate('/login', { replace: true });
  return '';
}
