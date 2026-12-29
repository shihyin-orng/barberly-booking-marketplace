// Shared server-only helpers for the Vercel serverless functions under /api.
// Files starting with "_" are not deployed as routes. Never import this from src/ (browser code).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';

// Minimal shape of Vercel's Node.js request/response helpers (avoids the heavy @vercel/node package).
export type ApiRequest = IncomingMessage & { body?: unknown; query?: Record<string, string | string[]> };
export type ApiResponse = ServerResponse & {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => ApiResponse;
};

function requireEnv(name: string): string {
  const v = process.env[name]?.replace(/\s+/g, ''); // keys and URLs never contain whitespace (a pasted line break broke one)
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}

// Service-role client: bypasses RLS, so only use it after checking who is asking.
const SUPABASE_URL = requireEnv('VITE_SUPABASE_URL');
export const supabaseAdmin = createClient(SUPABASE_URL, requireEnv('SUPABASE_SECRET_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});
// Token checks use the public (publishable) key — the standard way to validate a user's access token.
const supabaseAuth = createClient(SUPABASE_URL, requireEnv('VITE_SUPABASE_PUBLISHABLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

/** Error text that is safe to log: secrets (and anything after their prefix up to a quote) are masked. */
export function safeErr(e: unknown): string {
  const raw = e instanceof Error ? `${e.name}: ${e.message}` : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  return raw.replace(/(sb_secret_|sb_publishable_|sk_(?:test|live)_|rk_(?:test|live)_|whsec_|\bsk-|eyJ)[^"'\s]*(\s[^"']*)?/g, '$1[redacted]').slice(0, 300);
}

/** The signed-in Supabase user behind `Authorization: Bearer <access token>`, or null. */
export async function userFromRequest(req: ApiRequest) {
  const auth = req.headers.authorization ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return null;
  const { data, error } = await supabaseAuth.auth.getUser(token);
  if (error) console.error('auth: token rejected', error.status, safeErr(error));
  return error ? null : data.user;
}

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

/** booking_id from a JSON body, only if it looks like a UUID. */
export function readBookingId(req: ApiRequest): string {
  const { booking_id: id } = (req.body ?? {}) as { booking_id?: unknown };
  return isUuid(id) ? id : '';
}

export const SITE_URL = 'https://barber.orngstudio.com';

export { toStripeAmount } from './_money.js';
