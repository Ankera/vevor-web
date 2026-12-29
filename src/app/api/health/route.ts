import { appPlatform } from '@/lib/platform'

/** k8s liveness / readiness 探针 */
export const dynamic = 'force-dynamic'

/** 当前缓存存储（与 cache-handler/core.mjs 的 resolveCacheMode 规则一致）；开发模式不启用自定义缓存 */
function cacheMode() {
  if (process.env.NODE_ENV !== 'production') return 'next-default'
  if (process.env.NEXT_CACHE_BACKEND === 'filesystem') return 'filesystem'
  const on = ['on', 'true', '1', 'yes'].includes(String(process.env.REDIS_CACHE ?? '').trim().toLowerCase())
  return on && process.env.REDIS_URL ? 'redis' : 'memory'
}

export function GET() {
  return Response.json({ ok: true, env: process.env.APP_ENV || 'local', version: process.env.GIT_SHA ?? 'dev', platform: appPlatform() ?? 'all', cache: cacheMode() })
}
