import { beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ writes: [] as string[], fail: '' }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (table: string) => {
    const q = { eq: () => q, select: () => q, update: (v: object) => { h.writes.push(`${table} ${JSON.stringify(v)}`); return q; },
      then: (done: (r: unknown) => void) => done(h.fail === table ? { data: null, error: {} } : { data: [{ id: 'x' }], error: null }) };
    return q;
  } },
}));
import { saveAiDraft } from '@/lib/ai-draft';

beforeEach(() => { h.writes = []; h.fail = ''; });
it('saves captions first, then the intro', async () => {
  expect(await saveAiDraft('b', ' hi ', [{ photo_id: 'p', caption: ' ' }])).toBeNull();
  expect(h.writes).toEqual(['barber_photos {"caption":null}', 'barbers {"intro":"hi"}']);
});
it('keeps the public intro unchanged when a caption fails', async () => {
  h.fail = 'barber_photos';
  expect(await saveAiDraft('b', 'hi', [{ photo_id: 'p', caption: 'c' }])).toMatch(/Apply again/);
  expect(h.writes).toHaveLength(1);
});
it('reports an intro that wasn’t saved', async () => {
  h.fail = 'barbers';
  expect(await saveAiDraft('b', 'hi', [])).toMatch(/intro wasn’t/);
});
