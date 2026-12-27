import type { Address, Coupon, Order, User } from '@/types/user'

export const MOCK_TOKEN = 'mock-token'

export const USER: User = { id: 'u1', email: 'demo@vevor.com', name: 'Demo User', level: 'Gold', points: 1280 }

export const ORDERS: Order[] = Array.from({ length: 12 }, (_, i) => ({
  id: `VV2026${String(1000 + i)}`,
  status: (['unpaid', 'paid', 'shipped', 'completed', 'cancelled'] as const)[i % 5],
  total: 59.99 + i * 37.5,
  createdAt: new Date(Date.UTC(2026, 11, 20 - i)).toISOString(),
  items: (i % 3) + 1,
}))

export const ADDRESSES: Address[] = [
  { id: 'a1', name: 'Demo User', phone: '+1 626 000 0000', line1: '1 Main St', city: 'Los Angeles', zip: '90001', isDefault: true },
  { id: 'a2', name: 'Demo Office', phone: '+1 626 000 0001', line1: '200 Market St', city: 'San Francisco', zip: '94105', isDefault: false },
]

export const COUPONS: Coupon[] = [
  { id: 'c1', title: 'New user', discount: '$10 OFF', expiresAt: '2027-01-31T00:00:00Z' },
  { id: 'c2', title: 'Black Friday', discount: '15% OFF', expiresAt: '2027-02-28T00:00:00Z' },
]
