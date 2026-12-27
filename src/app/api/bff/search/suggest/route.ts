import type { NextRequest } from 'next/server'
import { bff, ok } from '@/lib/bff'
import { suggest } from '@/services/search'

/** GET /api/bff/search/suggest?q=ice —— 搜索联想（不需要登录） */
export const GET = bff(async (req: NextRequest) => {
  const q = req.nextUrl.searchParams.get('q')?.trim() ?? ''
  return ok(q ? await suggest(q) : [])
})
