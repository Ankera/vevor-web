import { readEdge, type HeaderReader } from '@/lib/edge'

export const PLATFORMS = ['pc', 'm'] as const
export type Platform = (typeof PLATFORMS)[number]

export function isPlatform(value: unknown): value is Platform {
  return value === 'pc' || value === 'm'
}

/**
 * 当前进程只服务哪一端（拆分部署用）：
 *   APP_PLATFORM=pc  → 这个进程只渲染 PC（app_pc）
 *   APP_PLATFORM=m   → 这个进程只渲染 M（app_m）
 *   不设置           → 同一个进程两端都服务（本地开发默认）
 * 同一个镜像、同一份代码，只是启动时环境变量不同。见 docs/split.md
 */
export function appPlatform(): Platform | undefined {
  const v = process.env.APP_PLATFORM?.trim().toLowerCase()
  return isPlatform(v) ? v : undefined
}

// ⚠️ 本地开发和兜底用；线上以 CDN 的 x-header-platform 为准。
//    与 deploy/cloudfront/platform-function.js（参考实现）的正则保持一致（pnpm check:platform 会校验）
export const TABLET_UA = /iPad|Tablet|PlayBook|Silk|Kindle/i
export const MOBILE_UA = /Mobi|iPhone|iPod|Android.+Mobile|Windows Phone|IEMobile|Opera Mini|BlackBerry/i

export function platformFromUA(ua: string | null | undefined): Platform {
  const s = ua ?? ''
  if (TABLET_UA.test(s)) return 'pc' // 平板归 PC
  return MOBILE_UA.test(s) ? 'm' : 'pc'
}

/**
 * 从请求头里判断端（传整个 headers 对象，如 req.headers），按顺序，第一个有结果的生效：
 *   1. APP_PLATFORM 环境变量 —— 拆分部署（app_pc / app_m）时进程固定服务一端
 *   2. x-header-platform     —— 线上 CloudFront Function 按 UA 算好的结果
 *   3. CloudFront-Is-Tablet-Viewer / CloudFront-Is-Mobile-Viewer —— CDN 没写 x-header-platform 时的兜底
 *   4. User-Agent            —— 本地开发
 * 规则：平板归 PC。只按设备判断，不提供"切换电脑版 / 手机版"。
 */
export function detectPlatform(headers: HeaderReader): Platform {
  const fixed = appPlatform()
  if (fixed) return fixed

  const edge = readEdge(headers)
  if (edge.platform) return edge.platform

  if (headers.get('cloudfront-is-tablet-viewer') === 'true') return 'pc'
  if (headers.get('cloudfront-is-mobile-viewer') === 'true') return 'm'
  if (headers.get('cloudfront-is-mobile-viewer') === 'false') return 'pc'

  return platformFromUA(headers.get('user-agent'))
}
