'use client'

import useSWR from 'swr'
import { goodsApi } from '@/apis/goods'

/** 实时库存，30 秒自动刷新一次 */
export const useStock = (id: string) => useSWR(['goods/stock', id], () => goodsApi.getStock(id), { refreshInterval: 30_000 })
