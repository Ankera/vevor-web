import type { NextRequest } from 'next/server'
import { bff, fail, ok } from '@/lib/bff'
import { addAddress, getAddresses } from '@/services/user'
import { isEmpty } from '@/utils'

/** GET /api/bff/user/addresses —— 地址列表（需要登录） */
export const GET = bff(async () => ok(await getAddresses()))

/** POST /api/bff/user/addresses —— 新增地址（需要登录） */
export const POST = bff(async (req: NextRequest) => {
  const body = await req.json().catch(() => ({}))
  for (const k of ['name', 'phone', 'line1', 'city', 'zip']) {
    if (isEmpty(body[k])) return fail(400, `${k} is required`, 'INVALID_PARAMS')
  }
  return ok(await addAddress({ ...body, isDefault: Boolean(body.isDefault) }))
})
