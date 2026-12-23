export type AccountRole = 'customer' | 'shop';
export function accountRole(metadata: Record<string, unknown> | undefined): AccountRole {
  return metadata?.['role'] === 'shop' ? 'shop' : 'customer';
}
export function signUpOptions(role: AccountRole, origin: string) {
  return { data: { role }, emailRedirectTo: origin };
}
export const roleMessages = {
  customer: {
    heading: 'Your next great hair day starts here.',
    english: 'Barbers near you are coming soon — browse & booking arrive in the next milestone.',
    chinese: '附近的理髮師即將上線 — 下一個里程碑會加上瀏覽與預約功能。',
  },
  shop: {
    heading: 'A new chapter for your craft.',
    english: 'Your barber dashboard is coming soon — profile, services & schedule arrive in the next milestone.',
    chinese: '理髮師後台即將上線 — 下一個里程碑會加上個人檔案、服務項目與排班管理。',
  },
};
