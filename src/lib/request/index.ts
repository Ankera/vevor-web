import 'server-only'
import { env } from '@/config/env'
import { getLogContext } from '@/lib/logger'
import { createRequest } from './core'
import { unwrapEnvelope } from './interceptors'
import { setupLogger } from './log'

/**
 * 服务端调用 Java 的默认实例：不带用户身份，结果可以被 ISR / 数据缓存复用。
 * 需要登录态的接口用 ./auth 里的 authHttp。
 */
export const http = createRequest({
  baseURL: env.JAVA_API_BASE_URL,
  timeout: 8000,
  headers: { Accept: 'application/json' },
})

/** requestId → W3C traceparent（00-<32 位 trace id>-<16 位 span id>-01），Java 侧可从 trace id 还原 requestId */
function toTraceparent(requestId: string) {
  const hex = requestId.replace(/[^0-9a-f]/gi, '').toLowerCase().padEnd(32, '0').slice(0, 32)
  const span = crypto.randomUUID().replace(/-/g, '').slice(0, 16)
  return `00-${hex}-${span}-01`
}

// ---- 请求拦截 ----
http.interceptors.request.use((config) => {
  if (!config.baseURL) throw new Error('JAVA_API_BASE_URL 未配置（本地可设 USE_MOCK=true 使用 mock 数据）')
  const cacheable = config.cache !== 'no-store' && config.next?.revalidate !== 0
  const requestId = getLogContext()?.requestId ?? crypto.randomUUID()
  config.headers = {
    ...config.headers,
    'X-Site': 'us', // TODO: 多站点接入后从请求上下文取（参与缓存 key，不同站点天然分开缓存）
    // 请求 id 与 Java 日志串联。注意：Next 会把请求头算进数据缓存的 key（只排除 traceparent / tracestate），
    // 可缓存的请求如果带随机的 X-Request-Id，每次 key 都不同、永远不命中。
    // 所以可缓存请求用 W3C traceparent 传递（不参与 key），不缓存的请求照常用 X-Request-Id。
    ...(cacheable ? { traceparent: toTraceparent(requestId) } : { 'X-Request-Id': requestId }),
  }
  config.meta = { ...config.meta, requestId }
  return config
})

// ---- 响应拦截 ----
setupLogger(http, 'java')
http.interceptors.response.use(unwrapEnvelope)

export { HttpError } from './core'
export type { RequestConfig } from './core'
