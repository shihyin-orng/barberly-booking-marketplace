import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { saveAiDraft, type AiDraft } from '@/lib/ai-draft';

/** Review and edit an AI draft. Nothing is saved until the shop presses Apply. */
export function AiDraftDialog({ barberId, draft, photoUrls, onApplied, onClose }: {
  barberId: string; draft: AiDraft; photoUrls: Map<string, string>;
  onApplied: (intro: string) => void; onClose: () => void;
}) {
  const [intro, setIntro] = useState(draft.intro);
  const [captions, setCaptions] = useState(draft.captions);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function apply() {
    setBusy(true); setError('');
    const problem = await saveAiDraft(barberId, intro, captions);
    setBusy(false);
    if (problem) setError(problem); else onApplied(intro.trim());
  }
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="book-dialog">
        <DialogTitle className="book-title">AI draft</DialogTitle>
        <DialogDescription className="dash-help">Check it and change anything you like. Apply replaces the current intro and photo captions; nothing is saved before that.</DialogDescription>
        <div>
          <label className="field-label" htmlFor="ai-intro">Intro</label>
          <textarea id="ai-intro" className="auth-input" rows={5} maxLength={300} value={intro} onChange={e => setIntro(e.target.value)} />
        </div>
        <ul className="ai-captions">
          {captions.map((c, i) => (
            <li key={c.photo_id}>
              <img src={photoUrls.get(c.photo_id)} alt="" />
              <div>
                <textarea className="auth-input" rows={2} maxLength={120} aria-label={`Caption for photo ${i + 1}`} value={c.caption}
                  onChange={e => setCaptions(captions.map(x => x === c ? { ...x, caption: e.target.value } : x))} />
                {c.refs.length > 0 && <small>Based on: {c.refs.join('、')}</small>}
              </div>
            </li>
          ))}
        </ul>
        {draft.refs.length > 0 && <p className="dash-help">Hairstyle references the AI looked up: {draft.refs.join('、')}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dash-actions">
          <button type="button" className="dark-button" onClick={apply} disabled={busy}>{busy ? 'Saving…' : 'Apply'}</button>
          <button type="button" className="outline-button" onClick={onClose} disabled={busy}>Cancel</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
