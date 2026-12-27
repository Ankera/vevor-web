import type { NextRequest } from 'next/server'
import { bff, fail, ok } from '@/lib/bff'
import { getStock } from '@/services/goods'

/** GET /api/bff/goods/stock?id=xxx —— 实时库存（不需要登录） */
export const GET = bff(async (req: NextRequest) => {
  const id = req.nextUrl.searchParams.get('id')
  if (!id) return fail(400, 'id is required', 'INVALID_PARAMS')
  return ok(await getStock(id))
})
