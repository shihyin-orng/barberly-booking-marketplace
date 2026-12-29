import { beforeEach, describe, expect, it, vi } from 'vitest';

// The real /api/bookings/checkout handler with Stripe and the database faked.
const h = vi.hoisted(() => ({ booking: {} as unknown, prev: null as unknown, create: vi.fn(), expire: vi.fn() }));
vi.mock('stripe', () => ({
  default: class { checkout = { sessions: { retrieve: async () => h.prev, create: h.create, expire: h.expire } }; },
}));
vi.mock('../../api/_shared.js', () => {
  const query: Record<string, unknown> = {
    maybeSingle: async () => ({ data: h.booking, error: null }),
    single: async () => ({ data: { currency: 'TWD' }, error: null }),
    then: (done: (r: unknown) => void) => done({ data: [{ id: 'b' }], error: null }),
  };
  for (const name of ['select', 'eq', 'filter', 'update']) query[name] = () => query;
  return {
    SITE_URL: 'https://example.test', toStripeAmount: (p: number) => p * 100, safeErr: String,
    readBookingId: () => 'b', userFromRequest: async () => ({ id: 'u' }), supabaseAdmin: { from: () => query },
  };
});
import handler from '../../api/bookings/checkout';

const iso = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
async function checkout(startsInMin: number, ageMin: number, prev: { id: string; status: string; url?: string } | null = null) {
  h.prev = prev;
  h.booking = {
    id: 'b', customer_id: 'u', status: 'pending_payment', price: 300, created_at: iso(-ageMin),
    stripe_checkout_session_id: prev?.id ?? null, booking_slots: [{ bookable_slots: { starts_at: iso(startsInMin) } }], services: null,
  };
  const out = { code: 0, body: {} as { url?: string; error?: string } };
  const res = { status(c: number) { out.code = c; return res; }, json(b: typeof out.body) { out.body = b; return res; } };
  await handler({ method: 'POST', headers: {} } as never, res as never);
  return `${out.code} ${out.body.url ?? out.body.error}`;
}
const open = { id: 's', status: 'open', url: 'old-page' };

describe('POST /api/bookings/checkout', () => {
  beforeEach(() => {
    h.create.mockReset().mockResolvedValue({ id: 'n', url: 'new-page' });
    h.expire.mockReset().mockResolvedValue({ status: 'expired' });
  });
  it('opens a page for a fresh booking', async () => expect(await checkout(120, 1)).toBe('200 new-page'));
  it('refuses a time that has passed and opens nothing', async () => {
    expect(await checkout(-10, 5)).toBe('409 this appointment time has already passed');
    expect(h.create).not.toHaveBeenCalled();
  });
  it('closes a page that is still open once the time has passed', async () => {
    expect(await checkout(-10, 5, open)).toBe('409 this appointment time has already passed');
    expect(h.expire).toHaveBeenCalledWith('s');
  });
  it('still reports a payment that already went through', async () =>
    expect(await checkout(-10, 5, { id: 's', status: 'complete' })).toBe('409 payment received, confirming it now'));
  it('late in the hold: reuses an open page, but never opens a new one', async () => {
    expect(await checkout(120, 40, open)).toBe('200 old-page');
    expect(await checkout(120, 40, { id: 's', status: 'expired' })).toBe('409 the time to pay has run out, please cancel it in My bookings and book again');
    expect(h.create).not.toHaveBeenCalled();
  });
});
