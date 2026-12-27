/**
 * 基于原生 fetch 的请求封装，API 风格参考 axios：
 *   const http = createRequest({ baseURL, timeout })
 *   http.interceptors.request.use(config => config)
 *   http.interceptors.response.use(res => res, err => Promise.reject(err))
 *   const goods = await http.get<Goods>('/goods/1', { params, next: { revalidate: 300, tags: ['goods:1'] } })
 *
 * 取消重复请求（cancelPrevious）：
 *   同一个请求（method + url + params）还没返回时又发了一次，自动取消上一次，上一次的 Promise
 *   以 HttpError(code: 'CANCELED') 结束，用 isCancel(e) 判断后忽略即可。
 *   - 浏览器实例 clientHttp 默认开启（只对 GET 生效；POST/PUT 等写操作取消了服务端也照样执行，所以不取消）
 *   - 服务端实例 http / authHttp 默认关闭：服务端一个实例被所有用户共用，开启会互相取消别人的请求
 *   - 单次调用可覆盖：clientHttp.get(url, { cancelPrevious: false })
 *   - 自定义"同一个请求"的判断：clientHttp.get(url, { cancelKey: 'search-suggest' })
 *
 * 为什么不用 axios：Next.js 的数据缓存 / ISR / revalidateTag 都挂在 fetch 上，
 * axios 走的是 Node http 模块，这些能力全部失效。
 */
import { withQuery, type Query } from '@/utils'

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type RequestConfig = {
  url: string
  method?: Method
  baseURL?: string
  params?: Query
  /** 请求体：普通对象自动 JSON.stringify；FormData / string 原样发送 */
  data?: unknown
  headers?: Record<string, string>
  /** 超时（毫秒） */
  timeout?: number
  /** Next.js 数据缓存：ISR 页面用 { revalidate, tags } */
  next?: { revalidate?: number | false; tags?: string[] }
  cache?: RequestCache
  signal?: AbortSignal
  /**
   * 同一请求未返回时再次发起，是否取消上一次。
   * 默认：实例配置的值（clientHttp 为 true，服务端为 false）；只对 GET 生效，除非显式传 true
   */
  cancelPrevious?: boolean
  /** 判断"同一个请求"的 key，默认 method + url + params */
  cancelKey?: string
  /** 拦截器之间传递数据（如请求开始时间） */
  meta?: Record<string, unknown>
}

export type HttpResponse<T = unknown> = {
  status: number
  headers: Headers
  data: T
  config: RequestConfig
}

export class HttpError extends Error {
  status?: number
  /** 业务错误码（Java 返回的 code） */
  code?: string | number
  config: RequestConfig
  response?: HttpResponse
  constructor(message: string, init: { config: RequestConfig; status?: number; code?: string | number; response?: HttpResponse }) {
    super(message)
    this.name = 'HttpError'
    this.config = init.config
    this.status = init.status
    this.code = init.code
    this.response = init.response
  }
}

/** 是否是被取消的请求（主动取消 / 被后一次相同请求取消 / 外部 signal 取消） */
export const isCancel = (e: unknown): boolean => e instanceof HttpError && e.code === 'CANCELED'

const CANCEL_REASON = 'CanceledError'

/** 合并多个 AbortSignal：任意一个触发就取消（兼容没有 AbortSignal.any 的旧浏览器） */
function anySignal(signals: Array<AbortSignal | undefined>): AbortSignal | undefined {
  const list = signals.filter((s): s is AbortSignal => Boolean(s))
  if (list.length <= 1) return list[0]
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(list)
  const ctrl = new AbortController()
  for (const s of list) {
    if (s.aborted) return AbortSignal.abort(s.reason)
    s.addEventListener('abort', () => ctrl.abort(s.reason), { once: true })
  }
  return ctrl.signal
}

type Fulfilled<V> = (value: V) => V | Promise<V>
type Rejected = (error: HttpError) => unknown

class InterceptorManager<V> {
  handlers: Array<{ fulfilled?: Fulfilled<V>; rejected?: Rejected } | null> = []
  /** 返回 id，可用 eject(id) 移除 */
  use(fulfilled?: Fulfilled<V>, rejected?: Rejected): number {
    this.handlers.push({ fulfilled, rejected })
    return this.handlers.length - 1
  }
  eject(id: number) {
    this.handlers[id] = null
  }
}

function toHttpError(e: unknown, config: RequestConfig): HttpError {
  if (e instanceof HttpError) return e
  if (e === CANCEL_REASON || (e instanceof Error && e.name === 'AbortError')) {
    return new HttpError(`Request canceled: ${config.url}`, { config, code: 'CANCELED' })
  }
  if (e instanceof Error && e.name === 'TimeoutError') {
    return new HttpError(`Request timeout: ${config.url}`, { config, code: 'TIMEOUT' })
  }
  return new HttpError(e instanceof Error ? e.message : String(e), { config, code: 'NETWORK_ERROR' })
}

async function send(config: RequestConfig, cancelSignal?: AbortSignal): Promise<HttpResponse> {
  const { baseURL = '', url, params, data, timeout, signal } = config
  const headers = new Headers(config.headers)

  let body: BodyInit | undefined
  if (data !== undefined) {
    if (data instanceof FormData || typeof data === 'string') {
      body = data
    } else {
      body = JSON.stringify(data)
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
    }
  }

  const r = await fetch(withQuery(baseURL + url, params), {
    method: config.method ?? 'GET',
    headers,
    body,
    cache: config.cache,
    next: config.next,
    signal: anySignal([signal, cancelSignal, timeout ? AbortSignal.timeout(timeout) : undefined]),
  })

  const isJSON = (r.headers.get('content-type') ?? '').includes('application/json')
  const res: HttpResponse = {
    status: r.status,
    headers: r.headers,
    data: isJSON ? await r.json() : await r.text(),
    config,
  }
  if (!r.ok) throw new HttpError(`HTTP ${r.status}: ${url}`, { config, status: r.status, response: res })
  return res
}

export function createRequest(defaults: Partial<RequestConfig> = {}) {
  const interceptors = {
    request: new InterceptorManager<RequestConfig>(),
    response: new InterceptorManager<HttpResponse>(),
  }
  /** 进行中的请求：key → 取消控制器 */
  const pending = new Map<string, AbortController>()

  /**
   * 这次请求要不要参与"取消上一次"：
   *   单次调用传了 false → 不取消；传了 true → 取消（任何 method）
   *   没传 → 用实例默认值，且只对 GET 生效
   */
  function cancelKeyOf(c: RequestConfig, explicit: boolean | undefined): string | undefined {
    const method = c.method ?? 'GET'
    const enabled = explicit ?? (Boolean(defaults.cancelPrevious) && method === 'GET')
    if (!enabled) return undefined
    return c.cancelKey ?? `${method} ${c.baseURL ?? ''}${c.url}?${JSON.stringify(c.params ?? {})}`
  }

  async function request<T = unknown>(input: RequestConfig): Promise<T> {
    let config: RequestConfig = {
      ...defaults,
      ...input,
      headers: { ...defaults.headers, ...input.headers },
      meta: { ...input.meta },
    }

    let key: string | undefined
    let ctrl: AbortController | undefined
    try {
      for (const h of interceptors.request.handlers) if (h?.fulfilled) config = await h.fulfilled(config)

      key = cancelKeyOf(config, input.cancelPrevious)
      if (key) {
        pending.get(key)?.abort(CANCEL_REASON) // 取消上一次相同的请求
        ctrl = new AbortController()
        pending.set(key, ctrl)
      }

      let res = await send(config, ctrl?.signal)
      for (const h of interceptors.response.handlers) if (h?.fulfilled) res = await h.fulfilled(res)
      return res.data as T
    } catch (e) {
      // 依次交给错误拦截器：拦截器返回值 = 兜底结果；继续抛出 = 交给下一个
      let err = toHttpError(e, config)
      for (const h of interceptors.response.handlers) {
        if (!h?.rejected) continue
        try {
          return (await h.rejected(err)) as T
        } catch (next) {
          err = toHttpError(next, config)
        }
      }
      throw err
    } finally {
      if (key && pending.get(key) === ctrl) pending.delete(key)
    }
  }

  /** 手动取消：传 key 取消一个，不传取消全部进行中的请求（如页面卸载时） */
  function cancel(key?: string) {
    if (key) {
      pending.get(key)?.abort(CANCEL_REASON)
      pending.delete(key)
      return
    }
    for (const c of pending.values()) c.abort(CANCEL_REASON)
    pending.clear()
  }

  type Opts = Omit<RequestConfig, 'url' | 'method' | 'data'>
  return {
    interceptors,
    request,
    cancel,
    get: <T>(url: string, opts?: Opts) => request<T>({ ...opts, url, method: 'GET' }),
    delete: <T>(url: string, opts?: Opts) => request<T>({ ...opts, url, method: 'DELETE' }),
    post: <T>(url: string, data?: unknown, opts?: Opts) => request<T>({ ...opts, url, data, method: 'POST' }),
    put: <T>(url: string, data?: unknown, opts?: Opts) => request<T>({ ...opts, url, data, method: 'PUT' }),
    patch: <T>(url: string, data?: unknown, opts?: Opts) => request<T>({ ...opts, url, data, method: 'PATCH' }),
  }
}

export type RequestInstance = ReturnType<typeof createRequest>
