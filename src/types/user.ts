export type User = { id: string; email: string; name: string; avatar?: string; level: string; points: number }
export type OrderStatus = 'unpaid' | 'paid' | 'shipped' | 'completed' | 'cancelled'
export type Order = { id: string; status: OrderStatus; total: number; createdAt: string; items: number }
export type Address = { id: string; name: string; phone: string; line1: string; city: string; zip: string; isDefault: boolean }
export type Coupon = { id: string; title: string; discount: string; expiresAt: string }
export type Paged<T> = { list: T[]; page: number; pageSize: number; total: number }
