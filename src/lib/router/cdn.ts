/**
 * CDN 缓存时间 → Cache-Control 响应头。
 *
 * 写法（在 config/routes.ts 每个路由的 cdn 字段）：
 *   '30m'  30 分钟      '5m'  5 分钟      '1h'  1 小时      '90s'  90 秒
 *   'none' 不缓存（个性化页面：我的、购物车、结算…）
 *
 * 生成的头：
 *   public, max-age=0, s-maxage=1800, stale-while-revalidate=60, stale-if-error=86400
 *     max-age=0               浏览器不缓存 HTML，每次都问 CDN（发版、改价后用户能尽快看到）
 *     s-maxage                CDN（CloudFront）缓存多久 ← 就是路由表里配的时间
 *     stale-while-revalidate  过期后 60 秒内先返回旧页面，后台去源站更新
 *     stale-if-error          源站出错时，1 天内的旧页面仍可返回（兜底，不至于整站挂）
 */
export type CdnTtl = 'none' | `${number}s` | `${number}m` | `${number}h`

const UNIT = { s: 1, m: 60, h: 3600 } as const

export const CDN_STALE_WHILE_REVALIDATE = 60
export const CDN_STALE_IF_ERROR = 86400
/** 路由表外的 URL（404）只缓存很短时间，避免新上线的页面被旧的 404 挡住 */
export const CDN_NOT_FOUND_TTL: CdnTtl = '1m'

/** '30m' → 1800；'none' → 0 */
export function ttlSeconds(ttl: CdnTtl): number {
  if (ttl === 'none') return 0
  const m = /^(\d+)([smh])$/.exec(ttl)
  if (!m) throw new Error(`CDN 缓存时间格式错误：${ttl}（应为 30m、5m、1h、90s 或 none）`)
  return Number(m[1]) * UNIT[m[2] as keyof typeof UNIT]
}

export function cdnCacheControl(ttl: CdnTtl): string {
  const s = ttlSeconds(ttl)
  if (s === 0) return 'private, no-cache, no-store, max-age=0, must-revalidate'
  return `public, max-age=0, s-maxage=${s}, stale-while-revalidate=${CDN_STALE_WHILE_REVALIDATE}, stale-if-error=${CDN_STALE_IF_ERROR}`
}
