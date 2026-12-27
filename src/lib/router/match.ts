import { routes, type RouteDef, type RouteName } from '@/config/routes'
import type { Platform } from '@/lib/platform'
import { compilePattern, execPattern } from '@/lib/router/pattern'

const table = (Object.keys(routes) as RouteName[]).map((name) => {
  const def: RouteDef = routes[name]
  return { name, def, compiled: compilePattern(def.pattern) }
})

export type RouteMatch = { name: RouteName; def: RouteDef; params: Record<string, string> }

/** 按路由表顺序匹配对外 URL */
export function matchRoute(pathname: string): RouteMatch | undefined {
  for (const r of table) {
    const params = execPattern(r.compiled, pathname)
    if (params) return { name: r.name, def: r.def, params }
  }
}

/** 对外 URL → 内部页面路径：/goods/[id] + { id: '0109…' } → /goods/0109… */
export function toInternalPath(def: RouteDef, params: Record<string, string>): string {
  const page = def.page ?? def.pattern
  return page.replace(/\[(\w+)\]/g, (_, n: string) => encodeURIComponent(params[n] ?? ''))
}

/** 当前端是否有这个页面 */
export function hasPlatform(def: RouteDef, platform: Platform): boolean {
  return def.platforms.includes(platform)
}
