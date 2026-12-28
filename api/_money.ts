// Pure helper (no env, no network) so it can be unit-tested.
// Stripe's zero-decimal currencies use ×1; everything else (TWD included) is 2-decimal → ×100.
// platform_settings.currency_minor_units is display-only and must NOT drive this.
const ZERO_DECIMAL = new Set(['bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'vnd', 'vuv', 'xaf', 'xof', 'xpf']);
export function toStripeAmount(price: number, currency: string): number {
  return price * (ZERO_DECIMAL.has(currency.toLowerCase()) ? 1 : 100);
}
