import 'server-only'
import { cookies } from 'next/headers'
import { env } from '@/config/env'
import { getLogContext } from '@/lib/logger'
import { createRequest } from './core'
import { unwrapEnvelope } from './interceptors'
import { setupLogger } from './log'

/**
 * 服务端带登录态调用 Java：自动把 httpOnly cookie 里的 token 转成 Authorization 头。
 * 注意：读取 cookies() 会让页面变成 SSR（每次请求渲染），ISR / 静态页面不要用它。
 */
export const authHttp = createRequest({
  baseURL: env.JAVA_API_BASE_URL,
  timeout: 8000,
  cache: 'no-store', // 用户数据永不缓存
  headers: { Accept: 'application/json' },
})

authHttp.interceptors.request.use(async (config) => {
  const token = (await cookies()).get(env.TOKEN_COOKIE)?.value
  if (!config.baseURL) throw new Error('JAVA_API_BASE_URL 未配置（本地可设 USE_MOCK=true 使用 mock 数据）')
  config.headers = {
    ...config.headers,
    'X-Request-Id': getLogContext()?.requestId ?? crypto.randomUUID(), // 与 Java 日志串联
    'X-Site': 'us',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
  return config
})

setupLogger(authHttp, 'java-auth')
authHttp.interceptors.response.use(unwrapEnvelope)
