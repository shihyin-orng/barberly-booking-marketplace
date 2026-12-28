import { toStripeAmount } from '../../api/_money';

describe('toStripeAmount', () => {
  it('scales TWD (2-decimal in Stripe) by 100', () => {
    expect(toStripeAmount(300, 'twd')).toBe(30000);
    expect(toStripeAmount(2200, 'TWD')).toBe(220000);
  });
  it('leaves zero-decimal currencies as-is', () => {
    expect(toStripeAmount(300, 'jpy')).toBe(300);
  });
});
