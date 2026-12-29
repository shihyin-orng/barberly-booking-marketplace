import { taipeiDate } from '@/lib/barberly';

export type Split = { gross: number; platform: number; shop: number; count: number };

/** Sum the split of owed bookings (the checked rows, or a whole list). Amounts are whole units. */
export function owedTotals(rows: { price: number | null; platform_cut: number | null; shop_cut: number | null }[]): Split {
  return rows.reduce<Split>((t, r) => ({
    gross: t.gross + (r.price ?? 0), platform: t.platform + (r.platform_cut ?? 0), shop: t.shop + (r.shop_cut ?? 0), count: t.count + 1,
  }), { gross: 0, platform: 0, shop: 0, count: 0 });
}

/** Sum built batches. Cancelled ones never count: their bookings are back in the owed pool. */
export function payoutTotals(rows: { status: string; gross: number; platform_cut: number; shop_cut: number; bookings_count: number }[]): Split {
  return rows.filter(p => p.status !== 'cancelled').reduce<Split>((t, p) => ({
    gross: t.gross + p.gross, platform: t.platform + p.platform_cut, shop: t.shop + p.shop_cut, count: t.count + p.bookings_count,
  }), { gross: 0, platform: 0, shop: 0, count: 0 });
}

export type OwedFilter = { shopId: string; customerId: string; from: string; to: string };
export const NO_FILTER: OwedFilter = { shopId: '', customerId: '', from: '', to: '' };

/** Filters are view-only; dates are inclusive Taipei calendar dates of the payment. */
export function filterOwed<T extends { shop_id: string | null; customer_id: string | null; paid_at: string | null }>(rows: T[], f: OwedFilter): T[] {
  return rows.filter(r => {
    if (f.shopId && r.shop_id !== f.shopId) return false;
    if (f.customerId && r.customer_id !== f.customerId) return false;
    const day = r.paid_at ? taipeiDate(r.paid_at) : '';
    return (!f.from || day >= f.from) && (!f.to || day <= f.to);
  });
}

/** First and last day of the Taipei month containing `iso`. */
export function taipeiMonth(iso: string): { from: string; to: string } {
  const [y = 0, m = 1] = taipeiDate(iso).split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const prefix = `${y}-${String(m).padStart(2, '0')}`;
  return { from: `${prefix}-01`, to: `${prefix}-${String(last).padStart(2, '0')}` };
}

export const PAYOUT_LABELS: Record<string, string> = {
  pending_transfer: 'Pending',
  transferred: 'Transferred',
  cancelled: 'Cancelled',
};
