'use client'

import { useStock } from '@/hooks/useStock'

/**
 * CSR 示例：库存是实时数据，不能跟着 ISR 页面一起缓存，
 * 所以页面先用缓存的 HTML 秒开，库存在浏览器里单独请求。
 */
export function StockStatus({ id }: { id: string }) {
  const { data, error, isLoading } = useStock(id)
  if (error) return <span className="meta">Stock unavailable</span>
  if (isLoading || !data) return <span className="meta">Checking stock…</span>
  return <span className="meta">{data.available > 0 ? `In stock: ${data.available}` : 'Out of stock'}</span>
}
