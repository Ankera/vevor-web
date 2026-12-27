import type { NextRequest } from 'next/server'
import { bff, fail, ok } from '@/lib/bff'
import { addToCart, CART_COOKIE } from '@/services/cart'

/** POST /api/bff/cart  { goodsId, qty } —— 加入购物车（游客也可以） */
export const POST = bff(async (req: NextRequest) => {
  const { goodsId, qty = 1 } = await req.json().catch(() => ({}))
  if (typeof goodsId !== 'string' || !goodsId) return fail(400, 'goodsId is required', 'INVALID_PARAMS')
  const n = Math.max(1, Math.min(99, Number(qty) || 1))
  const { count, lines } = await addToCart(goodsId, n)
  const res = ok({ count })
  if (lines) {
    res.cookies.set(CART_COOKIE, JSON.stringify(lines), {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24 * 30,
    })
  }
  return res
})
