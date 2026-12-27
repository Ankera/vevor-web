import 'server-only'
import { cookies } from 'next/headers'
import { env } from '@/config/env'
import { HttpError } from '@/lib/request'
import { authHttp } from '@/lib/request/auth'
import { ADDRESSES, COUPONS, MOCK_TOKEN, ORDERS, USER } from '@/mocks/user'
import type { Address, Coupon, Order, Paged, User } from '@/types/user'

/**
 * 用户相关接口（服务端）。
 * 调用方：SSR 页面（如 /me）、BFF 接口（app/api/bff/user/*）。
 * 未登录时 Java 返回 401 → authHttp 抛出 HttpError(status 401)；mock 模式模拟同样的行为。
 */

async function mockAuth() {
  if ((await cookies()).get(env.TOKEN_COOKIE)?.value !== MOCK_TOKEN) {
    throw new HttpError('Unauthorized', { status: 401, code: 401, config: { url: 'mock' } })
  }
}

export async function getProfile(): Promise<User> {
  if (env.USE_MOCK) return mockAuth().then(() => USER)
  return authHttp.get<User>('/user/profile')
}

/** 当前登录用户；未登录返回 null（SSR 页面用） */
export async function getCurrentUser(): Promise<User | null> {
  return getProfile().catch(() => null)
}

export async function getOrders(page = 1, pageSize = 5): Promise<Paged<Order>> {
  if (env.USE_MOCK) {
    await mockAuth()
    return { list: ORDERS.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: ORDERS.length }
  }
  return authHttp.get<Paged<Order>>('/user/orders', { params: { page, pageSize } })
}

export async function getAddresses(): Promise<Address[]> {
  if (env.USE_MOCK) return mockAuth().then(() => ADDRESSES)
  return authHttp.get<Address[]>('/user/addresses')
}

export async function addAddress(input: Omit<Address, 'id'>): Promise<Address> {
  if (env.USE_MOCK) {
    await mockAuth()
    return { ...input, id: `a${Date.now()}` }
  }
  return authHttp.post<Address>('/user/addresses', input)
}

export async function getCoupons(): Promise<Coupon[]> {
  if (env.USE_MOCK) return mockAuth().then(() => COUPONS)
  return authHttp.get<Coupon[]>('/user/coupons')
}
