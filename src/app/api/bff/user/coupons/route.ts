import { bff, ok } from '@/lib/bff'
import { getCoupons } from '@/services/user'

/** GET /api/bff/user/coupons —— 我的优惠券（需要登录） */
export const GET = bff(async () => ok(await getCoupons()))
