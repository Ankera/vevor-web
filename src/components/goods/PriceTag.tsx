import { formatDiscount } from '@/utils'

/**
 * 价格（线上样式：$ 255 90，整数大、小数上标），带原价和折扣。
 * 读屏读完整价格（visually-hidden），视觉上拆开显示。
 */
export function PriceTag({ price, originalPrice, currency = 'USD', locale = 'en-US' }: { price: number; originalPrice?: number; currency?: string; locale?: string }) {
  const parts = new Intl.NumberFormat(locale, { style: 'currency', currency }).formatToParts(price)
  const symbol = parts.find((p) => p.type === 'currency')?.value ?? ''
  const integer = parts.filter((p) => p.type === 'integer' || p.type === 'group').map((p) => p.value).join('')
  const fraction = parts.find((p) => p.type === 'fraction')?.value ?? '00'
  const full = new Intl.NumberFormat(locale, { style: 'currency', currency }).format(price)
  const discount = formatDiscount(price, originalPrice)
  return (
    <div className="price-tag">
      <span className="visually-hidden">{full}</span>
      <span className="price-tag-now" aria-hidden="true">
        <span className="price-tag-symbol">{symbol}</span>
        <span className="price-tag-int">{integer}</span>
        <sup className="price-tag-fraction">{fraction}</sup>
      </span>
      {originalPrice && originalPrice > price && (
        <>
          <del className="price-tag-was">{new Intl.NumberFormat(locale, { style: 'currency', currency }).format(originalPrice)}</del>
          <span className="price-tag-off">{discount}</span>
        </>
      )}
    </div>
  )
}
