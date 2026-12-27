import 'server-only'
import { env } from '@/config/env'
import { HttpError, http } from '@/lib/request'
import { MOCK_TOKEN } from '@/mocks/user'
import { isEmail } from '@/utils'

/** 登录：成功返回 token（由 BFF 写入 httpOnly cookie，浏览器 JS 拿不到） */
export async function login(email: string, password: string): Promise<{ token: string; expiresIn: number }> {
  if (env.USE_MOCK) {
    if (!isEmail(email) || password.length < 6) {
      throw new HttpError('Invalid email or password', { status: 400, code: 'INVALID_CREDENTIALS', config: { url: 'mock' } })
    }
    return { token: MOCK_TOKEN, expiresIn: 60 * 60 * 24 * 7 }
  }
  return http.post('/auth/login', { email, password }, { cache: 'no-store' })
}
