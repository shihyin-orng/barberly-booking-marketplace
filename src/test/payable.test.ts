import { describe, expect, it } from 'vitest';
import { CHECKOUT_MINUTES, HOLD_MINUTES, NEW_CHECKOUT_WINDOW_MINUTES, paymentBlock } from '../../api/_payable';
import { canStillPay } from '@/lib/booking';

const now = Date.parse('2026-12-29T06:00:00Z');
const at = (min: number) => new Date(now + min * 60_000).toISOString();

describe('paymentBlock', () => {
  it('allows a fresh booking for a future time', () => expect(paymentBlock([at(120)], at(-1), now)).toBeNull());
  it('refuses once the appointment has started, even exactly at the start', () => {
    expect(paymentBlock([at(-1)], at(-5), now)).toBe('started');
    expect(paymentBlock([at(0)], at(-5), now)).toBe('started');
  });
  it('uses the earliest slot of a multi-slot booking', () => expect(paymentBlock([at(29), at(-1)], at(-5), now)).toBe('started'));
  it('refuses a booking that holds no slot', () => expect(paymentBlock([], at(-1), now)).toBe('started'));
  it('opens no new page after 25 minutes', () => {
    expect(paymentBlock([at(120)], at(-25), now)).toBeNull();
    expect(paymentBlock([at(120)], at(-26), now)).toBe('late');
    expect(paymentBlock([at(120)], 'bad date', now)).toBe('late');
  });
  it('closes every payment page before the booking is cancelled', () =>
    expect(NEW_CHECKOUT_WINDOW_MINUTES + CHECKOUT_MINUTES).toBeLessThan(HOLD_MINUTES));
});

describe('canStillPay', () => {
  it('is true only for a future start', () => {
    expect(canStillPay(at(1), now)).toBe(true);
    expect(canStillPay(at(0), now)).toBe(false);
    expect(canStillPay(null, now)).toBe(false);
  });
});
