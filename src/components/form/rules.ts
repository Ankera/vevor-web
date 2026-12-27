/**
 * 校验规则（纯函数，无 React 依赖，可单测）
 *
 *   rules={[
 *     { required: true },
 *     { type: 'email' },
 *     { min: 8, message: 'At least 8 characters' },
 *     { pattern: /\d/, message: 'Must contain a number' },
 *     { validator: async (v) => (await isTaken(v) ? 'Email already registered' : undefined) },
 *   ]}
 *
 * min / max / len：字符串按长度、数字按大小、数组按个数。
 * 默认提示是英文（站点语言），接入 i18n 后在 MESSAGES 里替换。
 */
export type Rule = {
  required?: boolean
  type?: 'email' | 'number' | 'url'
  min?: number
  max?: number
  len?: number
  pattern?: RegExp
  /** 只有空格算空 */
  whitespace?: boolean
  /** 返回字符串 = 错误信息；返回空 = 通过；也可以 throw Error */
  validator?: (value: unknown, values: Record<string, unknown>) => string | void | undefined | Promise<string | void | undefined>
  message?: string
}

export const MESSAGES = {
  required: (label: string) => `${label} is required`,
  email: () => 'Please enter a valid email address',
  number: (label: string) => `${label} must be a number`,
  url: () => 'Please enter a valid URL',
  min: (label: string, n: number, kind: Kind) =>
    kind === 'string' ? `${label} must be at least ${n} characters` : kind === 'array' ? `Please select at least ${n}` : `${label} must be at least ${n}`,
  max: (label: string, n: number, kind: Kind) =>
    kind === 'string' ? `${label} cannot exceed ${n} characters` : kind === 'array' ? `Please select at most ${n}` : `${label} cannot exceed ${n}`,
  len: (label: string, n: number) => `${label} must be exactly ${n} characters`,
  pattern: (label: string) => `${label} is invalid`,
}

type Kind = 'string' | 'number' | 'array'

/** 空值：undefined / null / '' / [] / false（单个复选框"同意条款"未勾选也算空） */
export function isEmptyValue(v: unknown, whitespace = false): boolean {
  if (v === undefined || v === null || v === false) return true
  if (typeof v === 'string') return whitespace ? v.trim() === '' : v === ''
  if (Array.isArray(v)) return v.length === 0
  return false
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const URL_RE = /^https?:\/\/[^\s/$.?#].[^\s]*$/i

function sizeOf(v: unknown): { kind: Kind; size: number } | undefined {
  if (typeof v === 'string') return { kind: 'string', size: v.length }
  if (typeof v === 'number') return { kind: 'number', size: v }
  if (Array.isArray(v)) return { kind: 'array', size: v.length }
  return undefined
}

/** 按顺序执行规则，返回第一条错误信息；全部通过返回 undefined */
export async function validateRules(
  rules: Rule[],
  value: unknown,
  values: Record<string, unknown> = {},
  label = 'This field',
): Promise<string | undefined> {
  for (const r of rules) {
    const empty = isEmptyValue(value, r.whitespace)
    if (r.required && empty) return r.message ?? MESSAGES.required(label)
    // 非必填且为空：其余规则跳过（例如选填的邮箱，没填就不校验格式）
    if (empty && !r.validator) continue

    if (r.type === 'email' && !(typeof value === 'string' && EMAIL.test(value.trim()))) return r.message ?? MESSAGES.email()
    if (r.type === 'url' && !(typeof value === 'string' && URL_RE.test(value.trim()))) return r.message ?? MESSAGES.url()
    if (r.type === 'number' && !(value !== '' && !Number.isNaN(Number(value)))) return r.message ?? MESSAGES.number(label)

    const s = sizeOf(r.type === 'number' ? Number(value) : value)
    if (s) {
      if (r.len !== undefined && s.size !== r.len) return r.message ?? MESSAGES.len(label, r.len)
      if (r.min !== undefined && s.size < r.min) return r.message ?? MESSAGES.min(label, r.min, s.kind)
      if (r.max !== undefined && s.size > r.max) return r.message ?? MESSAGES.max(label, r.max, s.kind)
    }
    if (r.pattern && !(typeof value === 'string' && r.pattern.test(value))) return r.message ?? MESSAGES.pattern(label)

    if (r.validator) {
      try {
        const msg = await r.validator(value, values)
        if (msg) return msg
      } catch (e) {
        return r.message ?? (e instanceof Error ? e.message : String(e))
      }
    }
  }
  return undefined
}
