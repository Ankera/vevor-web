'use client'

import { useState } from 'react'
import { cartApi } from '@/apis/cart'
import { Button } from '@/components/form'
import { HttpError } from '@/lib/request/client'
import { emitCartChange } from '@/hooks/useCartCount'

/**
 * 数量 + 加入购物车（CSR，调 BFF）。游客也能加购（购物车存在 cookie / Java 游客购物车）。
 * 成功后通知页头购物车角标刷新。
 */
export function AddToCart({ goodsId, disabled, block }: { goodsId: string; disabled?: boolean; block?: boolean }) {
  const [qty, setQty] = useState(1)
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)

  async function add() {
    setLoading(true)
    setStatus('')
    try {
      const { count } = await cartApi.add(goodsId, qty)
      emitCartChange(count)
      setStatus('Added to cart')
    } catch (e) {
      setStatus(e instanceof HttpError ? e.message : 'Failed to add to cart')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="add-to-cart">
      <label className="qty">
        <span className="visually-hidden">Quantity</span>
        <select value={qty} onChange={(e) => setQty(Number(e.target.value))} disabled={disabled}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>Qty: {n}</option>
          ))}
        </select>
      </label>
      <Button variant="primary" block={block} loading={loading} disabled={disabled} onClick={add}>
        Add to Cart
      </Button>
      <p className="meta" aria-live="polite">{status}</p>
    </div>
  )
}
