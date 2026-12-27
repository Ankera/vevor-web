import { navigate } from '@/lib/navigate'
import { createRequest, isCancel } from './core'
import { unwrapEnvelope } from './interceptors'

/**
 * 浏览器端实例：只调用本站的 /api/bff/*（由 Next 服务端再转发给 Java）。
 * 浏览器不直连 Java：token 存在 httpOnly cookie 里，前端 JS 拿不到，也避免跨域。
 */
export const clientHttp = createRequest({
  baseURL: '/api/bff',
  timeout: 10000,
  cancelPrevious: true, // 相同 GET 请求未返回又发一次 → 取消上一次（单次调用可传 cancelPrevious: false 关闭）
})

clientHttp.interceptors.response.use(unwrapEnvelope, (err) => {
  if (isCancel(err)) return Promise.reject(err) // 被取消的请求：不提示、不跳转，调用方用 isCancel 忽略
  if (err.status === 401 && typeof window !== 'undefined' && !err.config.meta?.skipAuthRedirect) {
    const from = encodeURIComponent(location.pathname + location.search)
    navigate(`/login?redirect=${from}`)
  }
  return Promise.reject(err)
})

export { HttpError, isCancel } from './core'
