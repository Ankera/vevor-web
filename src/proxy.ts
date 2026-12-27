import { NextRequest, NextResponse } from 'next/server'
import { readEdge } from '@/lib/edge'
import { detectPlatform } from '@/lib/platform'
import { CDN_NOT_FOUND_TTL, cdnCacheControl } from '@/lib/router/cdn'
import { hasPlatform, matchRoute, toInternalPath } from '@/lib/router/match'
import { pickQuery } from '@/lib/router/query'

/** 不存在的内部路径，会被 app/pc|m/(main)/[...notFound] 接住并返回 404 */
const NOT_FOUND = '/__not-found'

/**
 * 所有页面请求都经过这里：
 *   1. 识别端（APP_PLATFORM > x-header-platform 头 > CloudFront 设备头 > UA，平板归 PC）
 *   2. 用统一路由表 src/config/routes.ts 匹配对外 URL，取出参数
 *   3. 当前端没有该页面 → 本端 404
 *   4. 内部 rewrite：/diesel-heater-c_10321/xxx-p_0109… → /m/goods/10321/0109…（地址栏不变）
 *   5. 按路由表的 cdn 字段输出 Cache-Control（CDN 缓存时间）
 *   6. 只保留路由表 query 白名单里的查询参数（默认全部去掉）
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl
  const platform = detectPlatform(req.headers)

  const route = matchRoute(pathname)
  const found = route && hasPlatform(route.def, platform)
  const internal = found ? toInternalPath(route.def, route.params) : NOT_FOUND

  const url = req.nextUrl.clone()
  url.pathname = `/${platform}${internal === '/' ? '' : internal}`
  // 只把路由表 query 白名单里的参数交给页面；utm_*、gclid 等其余参数去掉（浏览器地址栏不变，前端埋点照样能读到）
  url.search = found ? pickQuery(req.nextUrl.searchParams, route.def.query) : ''

  // requestId：CloudFront / ALB 带来的优先，没有就生成；写进请求头传给页面和接口，并返回给浏览器方便排查
  const requestId = req.headers.get('x-request-id') || req.headers.get('x-amz-cf-id') || crypto.randomUUID()
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-request-id', requestId)

  const res = NextResponse.rewrite(url, { request: { headers: requestHeaders } })
  res.headers.set('x-request-id', requestId)
  if (process.env.APP_ENV !== 'prod') res.headers.set('X-Robots-Tag', 'noindex, nofollow') // test / pre / 本地不让搜索引擎收录
  res.headers.set('Vary', 'User-Agent') // 同一 URL 按端返回不同内容

  // CDN 缓存时间：只对 GET/HEAD 设置（Server Actions 是 POST 到页面 URL，不能缓存）。
  // Next 发现响应里已经有 Cache-Control 就不会再覆盖；页面出错（500）时 Next 仍会改成 no-store。
  if (req.method === 'GET' || req.method === 'HEAD') {
    res.headers.set('Cache-Control', cdnCacheControl(found ? route.def.cdn : CDN_NOT_FOUND_TTL))
  }
  res.headers.set('x-platform', platform) // 调试用：最终渲染的端，上线可去掉
  if (readEdge(req.headers).bot) res.headers.set('x-bot', '1') // 调试用
  if (route) res.headers.set('x-route', route.name) // 调试用
  return res
}

export const config = {
  // 排除接口、Next 内部资源（含开发环境的 __nextjs_*）、带扩展名的静态文件
  matcher: [
    '/((?!api/|_next/|__nextjs|.*\\.(?:ico|png|jpg|jpeg|gif|svg|webp|avif|txt|xml|js|css|map|woff2?)$).*)',
  ],
}