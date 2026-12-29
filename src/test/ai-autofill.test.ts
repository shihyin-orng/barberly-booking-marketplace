import { beforeEach, describe, expect, it, vi } from 'vitest';

// The real /api/ai/autofill handler and OpenAI wrapper, with the database and OpenAI's HTTP API faked.
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const BARBER = id(1);
const h = vi.hoisted(() => ({ user: null as { id: string } | null, tables: {} as Record<string, unknown>, claim: 'ok', downloads: [] as string[], db: [] as string[], logs: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: h.user }, error: h.user ? null : { status: 401, message: 'bad' } }) },
    from: (table: string) => {
      const q: Record<string, unknown> = {
        maybeSingle: async () => ({ data: h.tables[table], error: null }),
        then: (done: (r: unknown) => void) => done({ data: h.tables[table], error: null }),
      };
      for (const name of ['select', 'eq', 'in', 'is', 'update']) q[name] = (...args: unknown[]) => { h.db.push(`${table}.${name} ${JSON.stringify(args)}`); return q; };
      return q;
    },
    rpc: async (name: string, args: unknown) => (h.db.push(`${name} ${JSON.stringify(args)}`), { error: name === 'claim_ai_run' && h.claim === 'broken' ? { message: 'down' } : null, data: name === 'claim_ai_run' ? h.claim : [{ id: 'r1', name: '漸層推剪 Fade', category: 'cut', description: 'd', similarity: 0.8 }] }),
    storage: { from: () => ({ download: async (p: string) => { h.downloads.push(p); return { data: { type: 'image/png', arrayBuffer: async () => new ArrayBuffer(1) }, error: null }; } }) },
  }),
}));

let openai: ReturnType<typeof vi.fn>;
let replies: unknown[];
const reply = (content: unknown) => ({ choices: [{ message: { content: JSON.stringify(content) } }] });
async function call(photoIds: unknown = [id(11), id(12)], barberId: unknown = BARBER) {
  const { default: handler } = await import('../../api/ai/autofill');
  const out = { code: 0, body: {} as Record<string, unknown> };
  const res = { status(c: number) { out.code = c; return res; }, json(b: Record<string, unknown>) { out.body = b; return res; } };
  await handler({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { barber_id: barberId, photo_ids: photoIds } } as never, res as never);
  return out;
}

describe('POST /api/ai/autofill', () => {
  beforeEach(() => {
    for (const name of ['VITE_SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'VITE_SUPABASE_PUBLISHABLE_KEY']) vi.stubEnv(name, 'http://x.test');
    vi.stubEnv('OPENAI_API_KEY', 'sk-proj-test');
    vi.spyOn(console, 'error').mockImplementation(h.logs.mockReset());
    h.user = { id: 'shop' }; h.claim = 'ok'; h.downloads = []; h.db = [];
    h.tables = {
      barbers: { id: BARBER, shop_id: 'shop', name: 'Bob' }, style_refs: [],
      barber_photos: [{ id: id(11), storage_path: `${BARBER}/a.png` }, { id: id(12), storage_path: `${BARBER}/b.png` }],
    };
    replies = [
      reply({ photos: [{ photo: 'P1', description: '短髮' }, { photo: 'P2', description: '捲髮' }, { photo: 'P9', description: '不存在' }] }),
      reply({ intro: ' 你好 ', captions: [
        { photo: 'P1', caption: '漸層', ref_ids: ['r1', 'made-up'] }, { photo: 'P1', caption: '重複', ref_ids: [] },
        { photo: 'P9', caption: '不存在', ref_ids: [] }, { photo: 'P2', caption: '長'.repeat(500), ref_ids: [] },
      ] }),
    ];
    openai = vi.fn(async (url: string, init: { body: string }) => {
      const { input } = JSON.parse(init.body) as { input?: string[] };
      return new Response(JSON.stringify(url.endsWith('/embeddings') ? { data: input!.map((_, index) => ({ index, embedding: [index] })) } : replies.shift()));
    });
    vi.stubGlobal('fetch', openai);
  });

  it('returns a draft with only known photos, one caption each, real references and capped lengths', async () => {
    const { code, body } = await call();
    expect(code).toBe(200);
    expect(body).toEqual({ intro: '你好', refs: ['漸層推剪 Fade'], captions: [
      { photo_id: id(11), caption: '漸層', refs: ['漸層推剪 Fade'] }, { photo_id: id(12), caption: '長'.repeat(120), refs: [] },
    ] });
  });
  it('refuses everything it should before spending anything', async () => {
    h.user = null; expect((await call()).code).toBe(401);
    h.user = { id: 'other-shop' }; expect((await call()).code).toBe(404);
    h.user = { id: 'shop' };
    expect((await call([])).code).toBe(400);
    expect((await call(['not-an-id'])).code).toBe(400);
    expect((await call([1, 2, 3, 4, 5, 6, 7].map(id))).code).toBe(400);
    expect((await call([id(11)], 'x')).code).toBe(400);
    expect((await call([id(11), id(12), id(13)])).code).toBe(400);
    h.claim = 'shop'; expect((await call()).code).toBe(429);
    h.claim = 'platform'; expect((await call()).code).toBe(429);
    h.claim = 'broken'; expect((await call()).code).toBe(502);
    expect(openai).not.toHaveBeenCalled();
    expect(h.downloads).toEqual([]);
  });
  it('never reads a file outside the barber’s own folder', async () => {
    for (const path of [`${id(2)}/theirs.png`, `${BARBER}/../${id(2)}/theirs.png`, `${BARBER}/%2e%2e/x.png`, `${BARBER}/..\\x.png`]) {
      h.tables['barber_photos'] = [{ id: id(11), storage_path: path }];
      expect((await call([id(11)])).code).toBe(400);
    }
    expect(h.downloads).toEqual([]);
  });
  it('counts the run against the signed-in shop and only looks up this barber’s photos', async () => {
    await call();
    expect(h.db).toContain('claim_ai_run {"p_shop_id":"shop","p_shop_limit":10,"p_platform_limit":50}');
    expect(h.db).toContain(`barber_photos.eq ["barber_id","${BARBER}"]`);
  });
  it('gives references without a vector one before searching', async () => {
    h.tables['style_refs'] = [{ id: 's1', name: 'Fade', description: 'short' }];
    await call();
    expect(h.db).toContain('style_refs.update [{"embedding":"[0]"}]');
  });
  it('caps what a shop can make us send and what the model can make us show', async () => {
    h.tables['barbers'] = { id: BARBER, shop_id: 'shop', name: 'x'.repeat(1_000_000) };
    (replies[1] as { choices: { message: { content: string } }[] }).choices[0]!.message.content = JSON.stringify({ intro: '長'.repeat(900), captions: [] });
    expect(((await call()).body['intro'] as string).length).toBe(300);
    expect(Math.max(...openai.mock.calls.map(c => (c[1] as { body: string }).body.length))).toBeLessThan(10_000);
  });
  it('says so when no hairstyle can be seen', async () => {
    replies = [reply({ photos: [{ photo: 'P1', description: ' ' }] })];
    expect((await call()).code).toBe(422);
  });
  it('hides OpenAI’s error from the browser and the key from the log', async () => {
    openai.mockResolvedValue(new Response('{"error":{"message":"Incorrect API key provided: sk-proj-abc123."}}', { status: 401 }));
    const { code, body } = await call();
    expect(code).toBe(502);
    expect(JSON.stringify(body)).not.toMatch(/OpenAI|key/);
    expect(h.logs.mock.calls.flat().join(' ')).toContain('401');
    expect(h.logs.mock.calls.flat().join(' ')).not.toContain('abc123');
  });
});
