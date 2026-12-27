import 'server-only'
import { env } from '@/config/env'
import { http, HttpError } from '@/lib/request'
import { GOODS, goodsDetailOf } from '@/mocks/data'
import type { Goods, GoodsDetail, Stock } from '@/types/goods'

/** 404 转为 undefined，其他错误继续抛出 */
const orUndefined = (e: unknown) => {
  if (e instanceof HttpError && e.status === 404) return undefined
  throw e
}

// TODO: 接口路径以 Java 评审结果为准
/** 商品详情（详情页用）；列表用 listGoods 等返回的精简 Goods */
export async function getGoods(id: string): Promise<GoodsDetail | undefined> {
  if (env.USE_MOCK) {
    const g = GOODS.find((x) => x.id === id)
    return g && goodsDetailOf(g)
  }
  return http
    .get<GoodsDetail>(`/goods/${id}`, { next: { revalidate: 300, tags: [`goods:${id}`] } })
    .catch(orUndefined)
}

export async function listGoods(): Promise<Goods[]> {
  if (env.USE_MOCK) return GOODS
  return http.get<Goods[]>('/goods', { next: { revalidate: 300, tags: ['goods:list'] } })
}

export async function listGoodsByCategory(categoryId: string): Promise<Goods[]> {
  if (env.USE_MOCK) return GOODS.filter((g) => g.category.id === categoryId)
  return http.get<Goods[]>('/goods', {
    params: { categoryId },
    next: { revalidate: 600, tags: [`category:${categoryId}`] },
  })
}

/** 实时库存：不缓存 */
export async function getStock(id: string): Promise<Stock> {
  if (env.USE_MOCK) return { id, available: Math.floor(Math.random() * 50), updatedAt: new Date().toISOString() }
  return http.get<Stock>(`/goods/${id}/stock`, { cache: 'no-store' })
}
