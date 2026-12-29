export type AccountRole = 'customer' | 'shop' | 'admin';
/** Roles a person can pick at sign-up. Admin is promotion-only (a migration), never a sign-up choice. */
export type SignUpRole = Exclude<AccountRole, 'admin'>;

/** Role as the app uses it, read from profiles.role (never user_metadata). */
export function accountRole(profileRole: string | null | undefined): AccountRole {
  return profileRole === 'shop' || profileRole === 'admin' ? profileRole : 'customer';
}
/** Where a signed-in user lands. */
export function homeFor(role: AccountRole): string {
  return role === 'shop' ? '/shop' : role === 'admin' ? '/admin/payouts' : '/barbers';
}
export function signUpOptions(role: SignUpRole, origin: string) {
  return { data: { role }, emailRedirectTo: origin };
}
export const roleMessages = {
  customer: {
    heading: 'Your next great hair day starts here.',
    english: 'Barbers near you are coming soon — browse & booking arrive in the next milestone.',
    chinese: '附近的理髮師即將上線 — 下一個里程碑會加上瀏覽與預約功能。',
  },
};

export const SERVICE_CATEGORIES = ['cut', 'color', 'perm', 'beard'] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<ServiceCategory, string> = { cut: 'Cut', color: 'Color', perm: 'Perm', beard: 'Beard' };

/** All shop times are Taipei wall-clock time. */
export const SHOP_TIME_ZONE = 'Asia/Taipei';
const TAIPEI_OFFSET = '+08:00';

/** Prices are whole currency units (TWD has no decimals) — never ×100. */
export function formatPrice(price: number, currency = 'twd'): string {
  return `${currency.toUpperCase()} ${price.toLocaleString('en-US')}`;
}
/** Parse a price field: whole, non-negative integers only. */
export function parsePrice(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value <= 2_000_000_000 ? value : null;
}

function toMinutes(hhmm: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!match) return null;
  const h = Number(match[1]); const m = Number(match[2]);
  return h <= 24 && m < 60 && h * 60 + m <= 24 * 60 ? h * 60 + m : null;
}
function hhmm(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
function taipeiIso(date: string, minutes: number): string {
  // 24:00 rolls into the next day.
  if (minutes === 24 * 60) {
    const next = new Date(`${date}T00:00:00${TAIPEI_OFFSET}`);
    next.setUTCDate(next.getUTCDate() + 1);
    return next.toISOString();
  }
  return new Date(`${date}T${hhmm(minutes)}:00${TAIPEI_OFFSET}`).toISOString();
}

/**
 * Cut [start, end) on one Taipei date into back-to-back slots of `slotMinutes`.
 * Returns ISO (UTC) timestamps ready for bookable_slots. A trailing partial slot is dropped.
 */
export function generateDaySlots(date: string, start: string, end: string, slotMinutes: number): { starts_at: string; ends_at: string }[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || slotMinutes <= 0) return [];
  const from = toMinutes(start); const to = toMinutes(end);
  if (from === null || to === null || to <= from) return [];
  const slots: { starts_at: string; ends_at: string }[] = [];
  for (let t = from; t + slotMinutes <= to; t += slotMinutes) {
    slots.push({ starts_at: taipeiIso(date, t), ends_at: taipeiIso(date, t + slotMinutes) });
  }
  return slots;
}

/** Move a slot to a new Taipei start time on the same date, keeping its length. */
export function movedSlot(date: string, start: string, slotMinutes: number): { starts_at: string; ends_at: string } | null {
  const m = toMinutes(start);
  if (m === null || m + slotMinutes > 24 * 60) return null;
  return generateDaySlots(date, start, hhmm(m + slotMinutes), slotMinutes)[0] ?? null;
}

/** "2026-07-04" for an ISO instant, in Taipei. */
export function taipeiDate(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}
/** "09:30" for an ISO instant, in Taipei. */
export function taipeiTime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: SHOP_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

/** Storage key for a portfolio photo: the first segment must be the barber id (storage RLS checks it). */
export function photoPath(barberId: string, fileName: string, id: string = crypto.randomUUID()): string | null {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  const normalized = ext === 'jpeg' ? 'jpg' : ext;
  return ['jpg', 'png', 'webp'].includes(normalized) ? `${barberId}/${id}.${normalized}` : null;
}
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
