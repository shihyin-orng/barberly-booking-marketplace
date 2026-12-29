import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';

const db = vi.hoisted(() => {
  const row = (id: string, shop: string, price: number) => ({ booking_id: id, shop_id: shop, shop_name: `Shop ${shop}`, barber_name: 'B', service_name: 'Cut', customer_id: 'c', paid_at: '2026-12-29T02:00:00Z', price, platform_pct: 0.2, platform_cut: price / 5, shop_cut: price - price / 5 });
  return { owed: [row('1', 'A', 300), row('2', 'B', 1200)], rpc: [] as unknown[] };
});
vi.mock('@/hooks/use-profile', () => {
  const value = { user: { id: 'adm', email: 'admin@example.com' }, profile: { id: 'adm' }, role: 'admin', ready: true, error: '' };
  return { useProfile: () => value, signOutTo: vi.fn() };
});
vi.mock('@/integrations/supabase/client', () => {
  const query = (table: string) => {
    const result = () => ({ data: table === 'owed_bookings' ? db.owed : table === 'platform_settings' ? { currency: 'twd' } : [], error: null });
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok) };
    for (const k of ['select', 'order', 'in', 'maybeSingle']) q[k] = () => q;
    return q;
  };
  return { supabase: { from: query, rpc: (name: string, args: { p_booking_ids: string[] }) => {
    db.rpc.push([name, args]); db.owed = db.owed.filter(r => !args.p_booking_ids.includes(r.booking_id));
    return Promise.resolve({ data: 'p', error: null });
  } } };
});

import { AdminPayoutsPage } from '@/pages/AdminPayoutsPage';

it('builds for one shop, sends the confirmed total, and then shows the other shop again', async () => {
  render(<MemoryRouter><AdminPayoutsPage /></MemoryRouter>);
  fireEvent.click(await screen.findByLabelText(/Select Shop A/));
  expect(screen.getByLabelText(/Select Shop B/)).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Shop'), { target: { value: 'A' } });
  fireEvent.click(screen.getByText('Select all shown'));
  fireEvent.click(screen.getByText('Build payout'));
  await waitFor(() => expect(screen.getByLabelText(/Select Shop B/)).toBeEnabled());
  expect(db.rpc).toEqual([['build_payout', { p_booking_ids: ['1'], p_note: '', p_expected_shop_cut: 240 }]]);
});
