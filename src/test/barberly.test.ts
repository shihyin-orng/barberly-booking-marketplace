import { describe, expect, it } from 'vitest';
import { accountRole, formatPrice, generateDaySlots, homeFor, movedSlot, parsePrice, photoPath, roleMessages, signUpOptions, taipeiDate, taipeiTime } from '@/lib/barberly';

describe('Barberly account rules', () => {
  it('stores Customer as customer in sign-up metadata', () => {
    expect(signUpOptions('customer', 'https://example.com')).toEqual({ data: { role: 'customer' }, emailRedirectTo: 'https://example.com' });
  });
  it('stores Barber as shop in sign-up metadata', () => {
    expect(signUpOptions('shop', 'https://example.com').data.role).toBe('shop');
  });
  it('reads the role from profiles.role; only shop gets the shop branch (no admin branch)', () => {
    expect(accountRole('shop')).toBe('shop');
    expect(accountRole('customer')).toBe('customer');
    expect(accountRole('admin')).toBe('admin');
    expect(accountRole(undefined)).toBe('customer');
  });
  it('routes shops to /shop and customers to /barbers', () => {
    expect(homeFor('shop')).toBe('/shop');
    expect(homeFor('customer')).toBe('/barbers');
    expect(homeFor('admin')).toBe('/admin/payouts');
  });
  it('customers see discovery and booking coming next', () => {
    expect(roleMessages.customer.english).toBe('Barbers near you are coming soon — browse & booking arrive in the next milestone.');
  });
});

describe('prices are whole TWD', () => {
  it('parses whole non-negative integers only', () => {
    expect(parsePrice('300')).toBe(300);
    expect(parsePrice(' 2200 ')).toBe(2200);
    expect(parsePrice('0')).toBe(0);
    expect(parsePrice('12.5')).toBeNull();
    expect(parsePrice('-1')).toBeNull();
    expect(parsePrice('')).toBeNull();
  });
  it('formats without ×100', () => {
    expect(formatPrice(2200)).toBe('TWD 2,200');
  });
});

describe('slot publishing (Taipei time, 30-minute units)', () => {
  it('cuts 09:00–17:00 into 16 half-hour slots', () => {
    const slots = generateDaySlots('2026-07-04', '09:00', '17:00', 30);
    expect(slots).toHaveLength(16);
    expect(slots[0]).toEqual({ starts_at: '2026-07-04T01:00:00.000Z', ends_at: '2026-07-04T01:30:00.000Z' });
    expect(slots[15]!.ends_at).toBe('2026-07-04T09:00:00.000Z');
  });
  it('drops a trailing partial slot and rejects bad ranges', () => {
    expect(generateDaySlots('2026-07-04', '09:00', '10:15', 30)).toHaveLength(2);
    expect(generateDaySlots('2026-07-04', '10:00', '09:00', 30)).toEqual([]);
    expect(generateDaySlots('bad', '09:00', '10:00', 30)).toEqual([]);
  });
  it('handles a slot ending at midnight', () => {
    const slots = generateDaySlots('2026-07-04', '23:30', '24:00', 30);
    expect(slots).toEqual([{ starts_at: '2026-07-04T15:30:00.000Z', ends_at: '2026-07-04T16:00:00.000Z' }]);
  });
  it('moves a slot keeping its length', () => {
    expect(movedSlot('2026-07-04', '10:30', 30)).toEqual({ starts_at: '2026-07-04T02:30:00.000Z', ends_at: '2026-07-04T03:00:00.000Z' });
    expect(movedSlot('2026-07-04', '23:45', 30)).toBeNull();
  });
  it('shows instants in Taipei time', () => {
    expect(taipeiDate('2026-07-04T16:30:00.000Z')).toBe('2026-07-05');
    expect(taipeiTime('2026-07-04T01:00:00.000Z')).toBe('09:00');
  });
});

describe('photo storage paths', () => {
  it('puts the barber id first and keeps only image extensions', () => {
    expect(photoPath('b1', 'Cut.JPEG', 'u1')).toBe('b1/u1.jpg');
    expect(photoPath('b1', 'x.webp', 'u1')).toBe('b1/u1.webp');
    expect(photoPath('b1', 'x.gif', 'u1')).toBeNull();
  });
});
