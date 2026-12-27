import type { NextRequest } from 'next/server'
import { bff, ok } from '@/lib/bff'
import { getOrders } from '@/services/user'

/** GET /api/bff/user/orders?page=1&pageSize=5 —— 订单列表（需要登录） */
export const GET = bff(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams
  const page = Math.max(1, Number(sp.get('page')) || 1)
  const pageSize = Math.min(50, Math.max(1, Number(sp.get('pageSize')) || 5))
  return ok(await getOrders(page, pageSize))
})
