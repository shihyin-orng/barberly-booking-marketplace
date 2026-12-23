import { describe, expect, it } from 'vitest';
import { accountRole, roleMessages, signUpOptions } from '@/lib/barberly';
describe('Barberly account rules', () => {
  it('stores Customer as customer in sign-up metadata', () => {
    expect(signUpOptions('customer', 'https://example.com')).toEqual({ data: { role: 'customer' }, emailRedirectTo: 'https://example.com' });
  });
  it('stores Barber as shop in sign-up metadata', () => {
    expect(signUpOptions('shop', 'https://example.com').data.role).toBe('shop');
  });
  it('only exact shop metadata gets the barber role', () => {
    expect(accountRole({ role: 'shop' })).toBe('shop');
    expect(accountRole({ role: 'customer' })).toBe('customer');
    expect(accountRole({ role: 'admin' })).toBe('customer');
    expect(accountRole(undefined)).toBe('customer');
  });
  it('customers see discovery and booking coming next', () => {
    expect(roleMessages.customer.english).toBe('Barbers near you are coming soon — browse & booking arrive in the next milestone.');
  });
  it('barbers see profile, services and scheduling coming next', () => {
    expect(roleMessages.shop.english).toBe('Your barber dashboard is coming soon — profile, services & schedule arrive in the next milestone.');
  });
});
