import { bff, ok } from '@/lib/bff'
import { getCartCount } from '@/services/cart'

/** GET /api/bff/cart/count —— 页头购物车角标（每个页面都会调，必须快） */
export const GET = bff(async () => ok({ count: await getCartCount() }))
