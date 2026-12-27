'use client'

import useSWR from 'swr'
import { cartApi } from '@/apis/cart'

const KEY = 'cart/count'

/** 页头购物车角标数量（CSR：页面 HTML 对所有人一样、可以缓存） */
export const useCartCount = () => useSWR(KEY, () => cartApi.count().then((r) => r.count), { revalidateOnFocus: true })

/** 加购成功后调用，所有 useCartCount 的地方立即更新 */
export async function emitCartChange(count: number) {
  const { mutate } = await import('swr')
  await mutate(KEY, count, { revalidate: false })
}
