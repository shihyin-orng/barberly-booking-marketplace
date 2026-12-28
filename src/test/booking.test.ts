import { describe, expect, it } from 'vitest';
import { groupByDate, orderPhotos, repPhoto, safeNext, validStarts, type Slot } from '@/lib/booking';
import { errMessage } from '@/lib/errors';

// Five 30-min slots on 2026-12-27 Taipei: 09:00, 09:30, 10:00, (gap) 11:00, 11:30
const at = (hhmm: string) => new Date(`2026-12-27T${hhmm}:00+08:00`).toISOString();
const slot = (id: string, start: string, end: string): Slot => ({ id, starts_at: at(start), ends_at: at(end) });
const slots = [slot('e', '11:30', '12:00'), slot('a', '09:00', '09:30'), slot('b', '09:30', '10:00'), slot('c', '10:00', '10:30'), slot('d', '11:00', '11:30')];

describe('validStarts', () => {
  it('offers every free slot when a service needs 1 slot', () => {
    expect([...validStarts(slots, new Set(), 1).keys()]).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
  it('needs N back-to-back free slots, and a gap breaks the run', () => {
    const starts = validStarts(slots, new Set(), 3);
    expect([...starts.keys()]).toEqual(['a']);
    expect(starts.get('a')?.map(s => s.id)).toEqual(['a', 'b', 'c']);
  });
  it('skips starts whose run hits a held slot', () => {
    expect([...validStarts(slots, new Set(['b']), 2).keys()]).toEqual(['d']);
  });
  it('returns nothing for n < 1', () => {
    expect(validStarts(slots, new Set(), 0).size).toBe(0);
  });
});

describe('groupByDate', () => {
  it('groups by Taipei date in time order', () => {
    const late = { id: 'z', starts_at: '2026-12-27T16:30:00Z', ends_at: '2026-12-27T17:00:00Z' }; // 00:30 on 12-28 Taipei
    const days = groupByDate([...slots, late]);
    expect([...days.keys()]).toEqual(['2026-12-27', '2026-12-28']);
    expect(days.get('2026-12-27')?.map(s => s.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('photos', () => {
  const p = (path: string, is_featured: boolean, sort_order: number, created_at: string) => ({ storage_path: path, is_featured, sort_order, created_at });
  it('puts featured first, then sort order', () => {
    expect(orderPhotos([p('x', false, 0, '1'), p('y', true, 2, '2'), p('z', false, 1, '3')]).map(i => i.storage_path)).toEqual(['y', 'x', 'z']);
  });
  it('rep photo falls back to the newest, then null', () => {
    expect(repPhoto([p('x', false, 0, '2026-01-01'), p('y', false, 1, '2026-02-01')])?.storage_path).toBe('y');
    expect(repPhoto([])).toBeNull();
  });
});

describe('safeNext / errMessage', () => {
  it('only allows same-origin paths', () => {
    expect(safeNext('/barbers/123')).toBe('/barbers/123');
    expect(safeNext('//evil.example')).toBeNull();
    expect(safeNext('https://evil.example')).toBeNull();
    expect(safeNext('/\\evil')).toBeNull();
    expect(safeNext(null)).toBeNull();
  });
  it('reads the message off a PostgrestError-shaped object', () => {
    expect(errMessage({ message: 'one or more of those time slots were just taken', code: 'P0001' }, 'x')).toBe('one or more of those time slots were just taken');
    expect(errMessage(null, 'fallback')).toBe('fallback');
  });
});

describe('STATUS_LABELS', () => {
  it('shows a held booking as Reserved and a cancelled one as Cancelled', async () => {
    const { STATUS_LABELS } = await import('@/lib/booking');
    expect(STATUS_LABELS['pending_payment']).toBe('Reserved');
    expect(STATUS_LABELS['cancelled']).toBe('Cancelled');
  });
});
