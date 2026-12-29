import { taipeiDate } from '@/lib/barberly';

export type Slot = { id: string; starts_at: string; ends_at: string };
export type PhotoLike = { storage_path: string; is_featured: boolean; sort_order: number; created_at: string };

/** Featured photos first, then by sort_order, then oldest first. */
export function orderPhotos<T extends PhotoLike>(photos: T[]): T[] {
  return [...photos].sort((a, b) =>
    Number(b.is_featured) - Number(a.is_featured) || a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
}

/** The card photo: first featured, else the newest, else none. */
export function repPhoto<T extends PhotoLike>(photos: T[]): T | null {
  const featured = orderPhotos(photos.filter(p => p.is_featured));
  if (featured[0]) return featured[0];
  return [...photos].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}

export function sortSlots<T extends Slot>(slots: T[]): T[] {
  return [...slots].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

/**
 * A start slot is offered only when it and the next n−1 slots (in time order) are all free
 * and back-to-back — the same rule create_booking enforces on the server.
 * `slots` = every slot of the barber (held or not); `held` = slot ids that have a booking_slots row.
 */
export function validStarts<T extends Slot>(slots: T[], held: Set<string>, n: number): Map<string, T[]> {
  const sorted = sortSlots(slots);
  const result = new Map<string, T[]>();
  if (n < 1) return result;
  for (let i = 0; i + n <= sorted.length; i++) {
    const run = sorted.slice(i, i + n);
    const free = run.every(s => !held.has(s.id));
    const contiguous = run.every((s, k) => { const prev = run[k - 1]; return !prev || Date.parse(s.starts_at) === Date.parse(prev.ends_at); });
    const first = run[0];
    if (first && free && contiguous) result.set(first.id, run);
  }
  return result;
}

/** Group slots by their Taipei calendar date, keeping time order. */
export function groupByDate<T extends Slot>(slots: T[]): Map<string, T[]> {
  const days = new Map<string, T[]>();
  for (const slot of sortSlots(slots)) {
    const day = taipeiDate(slot.starts_at);
    days.set(day, [...(days.get(day) ?? []), slot]);
  }
  return days;
}

/** Only same-origin paths are allowed as a post-login return target. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null;
  return next;
}

/** Whether to offer "Pay now": the time is still ahead. The server (api/bookings/checkout) has the final say. */
export function canStillPay(startsAt: string | null, now = Date.now()): boolean {
  return !!startsAt && Date.parse(startsAt) > now;
}

export const STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Reserved',  // DB status pending_payment: time held, waiting for Stripe payment (M2.1)
  paid: 'Paid',
  cancelled: 'Cancelled',
};
