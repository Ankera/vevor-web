/**
 * 个人中心接口（浏览器端）。PC 和 M 共用，都请求本站 /api/bff/user/*。
 * 只能在 Client Component（'use client'）里用；服务端页面请用 services/user.ts。
 */
import { clientHttp } from '@/lib/request/client'
import type { Address, Coupon, Order, Paged, User } from '@/types/user'

export const userApi = {
  /** 页头用：未登录返回 null，不跳登录页 */
  getBrief: () =>
    clientHttp.get<User>('/user/profile', { meta: { skipAuthRedirect: true } }).catch((e) => {
      if (e?.status === 401) return null
      throw e
    }),
  getProfile: () => clientHttp.get<User>('/user/profile'),
  getOrders: (params: { page?: number; pageSize?: number } = {}) => clientHttp.get<Paged<Order>>('/user/orders', { params }),
  getAddresses: () => clientHttp.get<Address[]>('/user/addresses'),
  addAddress: (input: Omit<Address, 'id'>) => clientHttp.post<Address>('/user/addresses', input),
  getCoupons: () => clientHttp.get<Coupon[]>('/user/coupons'),
}
