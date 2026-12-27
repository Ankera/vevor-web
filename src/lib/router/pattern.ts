/**
 * 路由规则（pattern）工具，纯函数，proxy / 页面 / 脚本都能用。
 *
 * 语法：
 *   :name          动态参数，匹配到下一个字面量为止（不跨 /）
 *   :name(\\d+)    带正则约束的参数（正则里不要再写捕获组）
 *   其余字符        按字面量匹配
 *
 * 例：
 *   '/s/:keyword'                    → /s/ice
 *   '/:slug-c_:id(\\d+)'             → /diesel-heater-c_10321
 *   '/:category/:slug-p_:id(\\d+)'   → /diesel-heater-c_10321/vevor-diesel-air-heater-...-p_010918716540
 */

import { safeDecode } from '@/utils'

const PARAM = /:([A-Za-z_]\w*)(\((?:[^()\\]|\\.)*\))?/g
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export type CompiledPattern = { re: RegExp; names: string[] }

export function compilePattern(pattern: string): CompiledPattern {
  const names: string[] = []
  let src = ''
  let last = 0
  for (const m of pattern.matchAll(PARAM)) {
    src += escapeRe(pattern.slice(last, m.index))
    names.push(m[1])
    src += m[2] ? `(${m[2].slice(1, -1)})` : '([^/]+?)'
    last = (m.index ?? 0) + m[0].length
  }
  src += escapeRe(pattern.slice(last))
  if (pattern !== '/') src += '/?' // 允许结尾带 /
  return { re: new RegExp(`^${src}$`), names }
}

/** 匹配成功返回参数对象，失败返回 null */
export function execPattern(c: CompiledPattern, pathname: string): Record<string, string> | null {
  const m = c.re.exec(pathname)
  if (!m) return null
  return Object.fromEntries(c.names.map((n, i) => [n, safeDecode(m[i + 1])]))
}

/** 按规则生成 URL：buildPath('/s/:keyword', { keyword: 'ice maker' }) → '/s/ice%20maker' */
export function buildPath(pattern: string, params: Record<string, string | number> = {}): string {
  return pattern.replace(PARAM, (_, name: string) => {
    const v = params[name]
    if (v === undefined || v === '') throw new Error(`buildPath: 缺少参数 ${name}（${pattern}）`)
    return encodeURIComponent(String(v))
  })
}
