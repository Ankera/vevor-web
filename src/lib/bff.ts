import 'server-only'
import { NextResponse } from 'next/server'
import { logger, runWithContext, SLOW_MS } from '@/lib/logger'
import { HttpError } from '@/lib/request'

/**
 * BFF 接口（app/api/bff/**）统一的返回格式和错误处理。
 * 浏览器收到的格式和 Java 一致：{ code: 0, message, data }，clientHttp 的拦截器统一解包。
 */
export function ok<T>(data: T) {
  return NextResponse.json({ code: 0, message: 'ok', data }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export function fail(status: number, message: string, code: string | number = status) {
  return NextResponse.json({ code, message, data: null }, { status, headers: { 'Cache-Control': 'no-store' } })
}

/** 从请求头取 requestId（proxy / CloudFront / ALB 设置的），没有就生成 */
export function requestIdOf(headers: Headers): string {
  return headers.get('x-request-id') || headers.get('x-amz-cf-id') || headers.get('x-amzn-trace-id') || crypto.randomUUID()
}

/**
 * 包一层：
 *   - 建立日志上下文（requestId），这次请求里所有日志、调 Java 的 X-Request-Id 都用它
 *   - 访问日志：bff.access（method、path、status、ms）；5xx 记 error、慢请求记 warn
 *   - Java 的 HttpError 转成对应状态码，其他异常 500
 */
export function bff<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    const req = args[0] instanceof Request ? args[0] : undefined
    const requestId = req ? requestIdOf(req.headers) : crypto.randomUUID()
    const start = Date.now()
    const path = req ? new URL(req.url).pathname : undefined
    return runWithContext({ requestId }, async () => {
      let res: Response
      try {
        res = await handler(...args)
      } catch (e) {
        if (e instanceof HttpError) {
          res = fail(e.status ?? 502, e.message, e.code ?? e.status ?? 502)
        } else {
          logger.error('bff.exception', { path }, e)
          res = fail(500, 'Internal Server Error')
        }
      }
      const fields = { method: req?.method, path, status: res.status, ms: Date.now() - start }
      if (res.status >= 500) logger.error('bff.access', fields)
      else if (fields.ms >= SLOW_MS) logger.warn('bff.access', fields)
      else logger.info('bff.access', fields)
      res.headers.set('x-request-id', requestId)
      return res
    })
  }
}
