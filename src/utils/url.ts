/** URL / 查询参数工具 */

type QueryValue = string | number | boolean | null | undefined
export type Query = Record<string, QueryValue | QueryValue[]>

/** 拼查询串，自动忽略 null/undefined/''：buildQuery({ page: 2, sort: '' }) → "page=2" */
export function buildQuery(query: Query = {}): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    for (const item of Array.isArray(v) ? v : [v]) {
      if (item !== null && item !== undefined && item !== '') sp.append(k, String(item))
    }
  }
  return sp.toString()
}

/** 拼完整 URL：withQuery('/s/ice', { page: 2 }) → "/s/ice?page=2" */
export function withQuery(path: string, query?: Query): string {
  const qs = buildQuery(query)
  if (!qs) return path
  return path + (path.includes('?') ? '&' : '?') + qs
}

/** 只允许站内相对路径，防止开放重定向：safeRedirect('//evil.com') → '/' */
export function safeRedirect(target: string | null | undefined, fallback = '/'): string {
  return target && target.startsWith('/') && !target.startsWith('//') ? target : fallback
}
