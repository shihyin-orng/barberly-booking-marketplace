// The two OpenAI calls behind /api/ai/autofill. Server-only (reads OPENAI_API_KEY): never import this from src/.

/** Returns 1536 numbers, matching style_refs.embedding. Changing it means re-embedding every row. */
const EMBED_MODEL = 'text-embedding-3-small';
/** Must accept images and structured outputs. (The course's gpt-4o-mini shuts down on 2027-01-14.) */
const CHAT_MODEL = 'gpt-6-luna';

async function post<T>(path: string, signal: AbortSignal, body: unknown): Promise<T> {
  const key = process.env['OPENAI_API_KEY']?.replace(/\s+/g, '');
  if (!key) throw new Error('Missing env var OPENAI_API_KEY');
  const res = await fetch(`https://api.openai.com/v1${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(`OpenAI ${path} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as T;
}

/** Texts → vectors, in the same order. */
export async function embed(texts: string[], signal: AbortSignal): Promise<number[][]> {
  const out = await post<{ data: { index: number; embedding: number[] }[] }>('/embeddings', signal, { model: EMBED_MODEL, input: texts });
  return [...out.data].sort((a, b) => a.index - b.index).map(d => d.embedding);
}

export type UserContent = string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail: 'low' } })[];

/** One chat call whose reply has the shape of `schema`. The shape is guaranteed, the content is not: check it. */
export async function chatJson<T>(signal: AbortSignal, opts: { system: string; user: UserContent; name: string; schema: Record<string, unknown> }): Promise<T> {
  const out = await post<{ choices: { message: { content: string | null; refusal?: string | null } }[] }>('/chat/completions', signal, {
    model: CHAT_MODEL,
    reasoning_effort: 'low',
    max_completion_tokens: 4000,
    store: false,
    messages: [{ role: 'system', content: opts.system }, { role: 'user', content: opts.user }],
    response_format: { type: 'json_schema', json_schema: { name: opts.name, strict: true, schema: opts.schema } },
  });
  const message = out.choices[0]?.message;
  if (!message?.content) throw new Error(`model returned no content: ${message?.refusal ?? 'empty'}`);
  return JSON.parse(message.content) as T;
}
