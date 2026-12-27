import { PlatformBadge } from '@/components/PlatformBadge'
import type { Platform } from '@/lib/platform'

/**
 * 占位页：从线上 vevor.com 探测到的路由先登记、先能访问，页面内容后续单独开发。
 * 显示路由名、URL 规则、解析到的参数，方便联调路由。
 */
export function RoutePlaceholder({
  name,
  title,
  pattern,
  platform,
  params,
  query,
}: {
  name: string
  title: string
  pattern: string
  platform: Platform
  params?: Record<string, string>
  query?: Record<string, string | string[] | undefined>
}) {
  return (
    <section className="route-placeholder">
      <h1>
        {title} <PlatformBadge platform={platform} />
      </h1>
      <p className="meta">
        路由 <code>{name}</code> · 规则 <code>{pattern}</code>（待开发）
      </p>
      {params && Object.keys(params).length > 0 && <pre>params: {JSON.stringify(params, null, 2)}</pre>}
      {query && Object.keys(query).length > 0 && <pre>query: {JSON.stringify(query, null, 2)}</pre>}
    </section>
  )
}
