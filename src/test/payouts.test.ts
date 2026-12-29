import { describe, expect, it } from 'vitest';
import { NO_FILTER, filterOwed, owedTotals, payoutTotals, taipeiMonth } from '@/lib/payouts';

const rows = [
  { shop_id: 'a', customer_id: 'x', paid_at: '2026-12-29T02:00:00Z', price: 303, platform_cut: 61, shop_cut: 242 },
  { shop_id: 'b', customer_id: 'x', paid_at: '2026-12-31T17:00:00Z', price: 1200, platform_cut: 240, shop_cut: 960 },
];

describe('payout helpers', () => {
  it('adds up the split so both parts equal the gross', () => {
    const t = owedTotals(rows);
    expect(t).toEqual({ gross: 1503, platform: 301, shop: 1202, count: 2 });
    expect(t.platform + t.shop).toBe(t.gross);
  });
  it('leaves cancelled batches out', () => {
    const p = { gross: 300, platform_cut: 60, shop_cut: 240, bookings_count: 1 };
    expect(payoutTotals([{ status: 'transferred', ...p }, { status: 'cancelled', ...p }])).toEqual({ gross: 300, platform: 60, shop: 240, count: 1 });
  });
  it('filters by shop and by Taipei paid date', () => {
    expect(filterOwed(rows, NO_FILTER)).toHaveLength(2);
    expect(filterOwed(rows, { ...NO_FILTER, shopId: 'a' })).toEqual([rows[0]]);
    // 17:00 UTC on 31 Dec is already 1 Jan in Taipei.
    expect(filterOwed(rows, { ...NO_FILTER, from: '2027-01-01' })).toEqual([rows[1]]);
    expect(filterOwed(rows, { ...NO_FILTER, to: '2026-12-31' })).toEqual([rows[0]]);
  });
  it('finds the Taipei month', () => {
    expect(taipeiMonth('2028-01-31T17:00:00Z')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
});
