import { supabase } from '@/integrations/supabase/client';

/** Most photos one AI draft may read — keep in step with api/ai/autofill.ts. */
export const MAX_AI_PHOTOS = 6;

export type AiDraft = { intro: string; captions: { photo_id: string; caption: string; refs: string[] }[]; refs: string[] };

/** Ask our server to draft an intro and captions from the chosen photos. Nothing is saved. */
export async function requestAiDraft(barberId: string, photoIds: string[]): Promise<{ draft: AiDraft } | { error: string }> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { error: 'Please sign in again.' };
  try {
    const res = await fetch('/api/ai/autofill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ barber_id: barberId, photo_ids: photoIds }),
    });
    const body = (await res.json().catch(() => ({}))) as Partial<AiDraft> & { error?: string };
    if (res.ok && body.intro && body.captions && body.refs) return { draft: { intro: body.intro, captions: body.captions, refs: body.refs } };
    return { error: `No draft this time: ${body.error ?? 'the AI is unavailable right now, please try again later'}.` };
  } catch {
    return { error: 'We couldn’t reach the server. Please try again.' };
  }
}

/** Save a reviewed draft with the shop's own session (RLS allows only its own barbers and photos). Returns an error message or null. */
export async function saveAiDraft(barberId: string, intro: string, captions: { photo_id: string; caption: string }[]): Promise<string | null> {
  // Captions first, the intro last; pressing Apply again repeats all of it safely.
  // A photo deleted meanwhile (in another tab) matches no row, which is fine: there is nothing left to caption.
  const saved = await Promise.all(captions.map(c => supabase.from('barber_photos').update({ caption: c.caption.trim() || null }).eq('id', c.photo_id).eq('barber_id', barberId)));
  if (saved.some(r => r.error)) return 'Not everything was saved. Please press Apply again.';
  const { data, error } = await supabase.from('barbers').update({ intro: intro.trim() || null }).eq('id', barberId).select('id');
  return error || data.length !== 1 ? 'The captions were saved, but the intro wasn’t. Please press Apply again.' : null;
}
