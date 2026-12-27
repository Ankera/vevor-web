import 'server-only'
import { logger, SLOW_MS } from '@/lib/logger'
import type { RequestConfig, RequestInstance } from './core'

/**
 * 调用日志（只在服务端：http / authHttp 用；logger 依赖 node:async_hooks，不能进浏览器代码）：
 *   成功：debug（量大，默认不打）；超过 LOG_SLOW_MS（默认 1000ms）记 warn
 *   失败：error（4xx 业务错误记 warn）
 * 字段：target（java / java-auth）、method、url、status、ms、requestId、javaRequestId
 */
export function setupLogger(http: RequestInstance, target: string) {
  http.interceptors.request.use((config) => {
    config.meta = { ...config.meta, start: Date.now() }
    return config
  })
  const fields = (config: RequestConfig, extra: Record<string, unknown>) => ({
    target,
    method: config.method ?? 'GET',
    url: config.url,
    ms: Date.now() - Number(config.meta?.start ?? Date.now()),
    javaRequestId: config.meta?.requestId ?? config.headers?.['X-Request-Id'],
    ...extra,
  })
  http.interceptors.response.use(
    (res) => {
      const f = fields(res.config, { status: res.status })
      if (f.ms >= SLOW_MS) logger.warn('upstream.slow', f)
      else logger.debug('upstream.ok', f)
      return res
    },
    (err) => {
      if (err.code === 'CANCELED') return Promise.reject(err)
      const f = fields(err.config, { status: err.status, code: err.code })
      const isClientError = typeof err.status === 'number' && err.status < 500
      if (isClientError) logger.warn('upstream.fail', f, err)
      else logger.error('upstream.fail', f, err)
      return Promise.reject(err)
    },
  )
}
