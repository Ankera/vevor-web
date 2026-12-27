import 'server-only'
import { cookies } from 'next/headers'
import { env } from '@/config/env'
import { authHttp } from '@/lib/request/auth'

/**
 * 购物车（服务端）。游客也能加购：
 *   mock：存在 httpOnly cookie vv_cart（[{ id, qty }]）
 *   真实：Java 游客购物车 / 登录用户购物车（登录时合并），接口待评审
 */
const CART_COOKIE = 'vv_cart'
type Line = { id: string; qty: number }

async function readMock(): Promise<Line[]> {
  try {
    return JSON.parse((await cookies()).get(CART_COOKIE)?.value ?? '[]')
  } catch {
    return []
  }
}

export const countOf = (lines: Line[]) => lines.reduce((n, l) => n + l.qty, 0)

export async function getCartCount(): Promise<number> {
  if (env.USE_MOCK) return countOf(await readMock())
  return authHttp.get<{ count: number }>('/cart/count').then((r) => r.count)
}

/** 返回新的购物车内容（mock 时由 BFF 写回 cookie） */
export async function addToCart(id: string, qty: number): Promise<{ count: number; lines?: Line[] }> {
  if (env.USE_MOCK) {
    const lines = await readMock()
    const line = lines.find((l) => l.id === id)
    if (line) line.qty = Math.min(99, line.qty + qty)
    else lines.push({ id, qty })
    return { count: countOf(lines), lines }
  }
  return authHttp.post<{ count: number }>('/cart/items', { goodsId: id, qty })
}

export { CART_COOKIE }
