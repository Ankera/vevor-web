/**
 * Next.js 服务端钩子（Node 进程启动时加载一次）
 *   register：启动日志
 *   onRequestError：页面渲染、接口、proxy 里任何未捕获的错误都会到这里，统一记 error 日志
 *     （接入 Sentry 后也在这里上报）
 */
import type { Instrumentation } from 'next'

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { logger } = await import('@/lib/logger')
  logger.info('server.start')
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { logger } = await import('@/lib/logger')
  const header = request.headers['x-request-id']
  logger.error(
    'request.error',
    {
      requestId: Array.isArray(header) ? header[0] : header,
      method: request.method,
      path: request.path,
      route: context.routePath,
      routeType: context.routeType, // render / route / action / proxy
      revalidateReason: context.revalidateReason,
    },
    err,
  )
}
