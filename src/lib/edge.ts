/**
 * CDN（CloudFront Function）写入的请求头，统一在这里登记和读取。
 * 线上每个页面请求都会带上这些头；本地开发没有 CDN，读到的都是 undefined，各处自行兜底。
 *
 * 新增一个头：在 EDGE_HEADERS 里加一行，再在 readEdge() 里加解析。
 */
export const EDGE_HEADERS = {
  /** 渲染 PC 还是 M：'pc' | 'm'，CDN 默认 pc */
  platform: 'x-header-platform',
  /** 是否爬虫：'true' */
  bot: 'x-header-bot',
} as const

export type HeaderReader = Pick<Headers, 'get' | 'forEach'>

export type EdgeContext = {
  /** CDN 判断的端；没有这个头（本地开发）时为 undefined */
  platform?: 'pc' | 'm'
  /** 是否爬虫：只用于日志、限流、统计，不要给爬虫渲染不同内容（会被搜索引擎判定为作弊） */
  bot: boolean
  /** 所有 x-header-* 原始值，方便排查和透传给 Java */
  raw: Record<string, string>
}

export function readEdge(headers: HeaderReader): EdgeContext {
  const raw: Record<string, string> = {}
  headers.forEach((value, key) => {
    if (key.startsWith('x-header-')) raw[key] = value
  })
  const p = raw[EDGE_HEADERS.platform]?.trim().toLowerCase()
  return {
    platform: p === 'pc' || p === 'm' ? p : undefined,
    bot: raw[EDGE_HEADERS.bot]?.trim().toLowerCase() === 'true',
    raw,
  }
}
