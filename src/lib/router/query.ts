/**
 * URL 查询参数（?后面）与缓存
 *
 * 问题：广告和分享链接会带大量追踪参数（utm_*、gclid、fbclid…），每个值都不同。
 *   - 如果 CDN 缓存键包含全部查询参数 → 同一个页面被拆成成千上万份缓存，命中率暴跌
 *   - 如果页面读取 searchParams → 页面变成动态，失去整页缓存
 *
 * 做法：
 *   1. 路由表里每个路由声明自己会用到哪些参数（query 白名单，默认没有）
 *   2. proxy 只把白名单里的参数转给页面（内部 rewrite 时去掉其余参数）
 *   3. CDN 缓存键只包含白名单参数（docs/cdn.md）
 *   追踪参数不需要服务端：浏览器地址栏里还在，GTM / GA 在前端照样读得到
 */

/** 常见追踪参数：永远不参与渲染和缓存 */
export const TRACKING_PARAMS = [
  /^utm_/i,
  /^(gclid|gbraid|wbraid|gad_source|dclid|fbclid|msclkid|ttclid|twclid|li_fat_id|yclid|mc_cid|mc_eid|_ga|_gl|ref|spm|aff_id|affiliate|cid|sid)$/i,
]

export const isTrackingParam = (key: string) => TRACKING_PARAMS.some((re) => re.test(key))

/**
 * 只保留白名单参数，并按名字排序（?b=1&a=2 和 ?a=2&b=1 视为同一个）
 * @returns 新的 search 字符串（含 ?），没有参数时返回 ''
 */
export function pickQuery(search: URLSearchParams, allow: readonly string[] = []): string {
  if (!allow.length) return ''
  const out = new URLSearchParams()
  for (const key of [...new Set(search.keys())].sort()) {
    if (!allow.includes(key) || isTrackingParam(key)) continue
    for (const v of search.getAll(key)) if (v !== '') out.append(key, v)
  }
  const qs = out.toString()
  return qs ? `?${qs}` : ''
}
