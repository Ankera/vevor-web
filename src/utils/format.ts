/** 格式化工具：金额、数字、日期一律走 Intl，不手拼字符串 */

/** 价格：formatPrice(1299.9, 'USD', 'en-US') → "$1,299.90"；formatPrice(9.5, 'EUR', 'de-DE') → "9,50 €" */
export function formatPrice(value: number, currency = 'USD', locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value)
}

/** 折扣：formatDiscount(129.99, 199.99) → "-35%"；原价无效返回空串 */
export function formatDiscount(price: number, originalPrice?: number): string {
  if (!originalPrice || originalPrice <= price) return ''
  return `-${Math.round((1 - price / originalPrice) * 100)}%`
}

/** 数字缩写：formatCompact(12800) → "12.8K" */
export function formatCompact(value: number, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

/** 日期：formatDate('2026-12-25') → "Dec 25, 2026" */
export function formatDate(input: string | number | Date, locale = 'en-US', options?: Intl.DateTimeFormatOptions): string {
  const d = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat(locale, options ?? { year: 'numeric', month: 'short', day: 'numeric' }).format(d)
}
