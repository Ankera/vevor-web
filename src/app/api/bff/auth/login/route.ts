import type { NextRequest } from 'next/server'
import { env } from '@/config/env'
import { bff, fail, ok } from '@/lib/bff'
import { login } from '@/services/auth'

/**
 * POST /api/bff/auth/login  { email, password }
 * Java 返回 token → 写入 httpOnly cookie（浏览器 JS 读不到，防 XSS 窃取）。
 * 不设置 Domain：cookie 只属于当前站点域名，各站点账号不互通。
 */
export const POST = bff(async (req: NextRequest) => {
  const { email, password } = await req.json().catch(() => ({}))
  if (typeof email !== 'string' || typeof password !== 'string') return fail(400, 'email and password are required', 'INVALID_PARAMS')

  const { token, expiresIn } = await login(email, password)
  const res = ok({ loggedIn: true })
  res.cookies.set(env.TOKEN_COOKIE, token, {
    path: '/',
    maxAge: expiresIn,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
  })
  return res
})
