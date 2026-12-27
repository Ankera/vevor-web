import { bff, ok } from '@/lib/bff'
import { getProfile } from '@/services/user'

/** GET /api/bff/user/profile —— 个人资料（需要登录） */
export const GET = bff(async () => ok(await getProfile()))
