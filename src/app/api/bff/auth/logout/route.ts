import { env } from '@/config/env'
import { bff, ok } from '@/lib/bff'

/** POST /api/bff/auth/logout —— 清除登录 cookie（真实环境还要通知 Java 让 token 失效） */
export const POST = bff(async () => {
  const res = ok({ loggedIn: false })
  res.cookies.delete(env.TOKEN_COOKIE)
  return res
})
