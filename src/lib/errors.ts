/**
 * Supabase returns a PostgrestError — a plain object `{ message, details, hint, code }`,
 * not an Error instance — so `err instanceof Error` would hide the real DB message.
 */
export function errMessage(err: unknown, fallback: string): string {
  if (typeof err === 'string' && err.trim()) return err;
  if (err && typeof err === 'object' && 'message' in err) {
    const message = (err as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}
