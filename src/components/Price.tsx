import { formatPrice } from '@/utils'

/** 两端共用：价格展示（尺寸由 pc.css / m.css 的 .price 决定） */
export function Price({ value, currency = 'USD', locale = 'en-US' }: { value: number; currency?: string; locale?: string }) {
  return <strong className="price">{formatPrice(value, currency, locale)}</strong>
}
