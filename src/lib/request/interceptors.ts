/**
 * 公共拦截器（服务端、浏览器都能用）。
 * ⚠️ 这里不能引用只能在 Node 运行的东西（logger 用了 node:async_hooks）：浏览器端的 clientHttp 也引用这个文件。
 * 服务端调用日志在 ./log.ts。
 */
import { HttpError, type HttpResponse } from './core'

/**
 * Java 统一响应格式（待接口评审确认）：{ code: 0, message: 'ok', data: {...} }
 * code 不为 0 视为业务错误，抛出 HttpError，页面里统一 try/catch 或交给 error.tsx。
 */
export type ApiEnvelope<T = unknown> = { code: number | string; message?: string; data: T }

const isEnvelope = (v: unknown): v is ApiEnvelope =>
  typeof v === 'object' && v !== null && 'code' in v && 'data' in v

/** 响应拦截：解包 data / 业务错误转异常 */
export function unwrapEnvelope(res: HttpResponse): HttpResponse {
  const body = res.data
  if (!isEnvelope(body)) return res
  if (body.code !== 0 && body.code !== '0') {
    throw new HttpError(body.message ?? 'Business error', { config: res.config, status: res.status, code: body.code, response: res })
  }
  return { ...res, data: body.data }
}
