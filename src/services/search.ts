import 'server-only'
import { env } from '@/config/env'
import { http } from '@/lib/request'
import { GOODS } from '@/mocks/data'
import type { Goods } from '@/types/goods'

export async function searchGoods(keyword: string): Promise<Goods[]> {
  if (env.USE_MOCK) {
    const kw = keyword.toLowerCase()
    return GOODS.filter((g) => g.title.toLowerCase().includes(kw))
  }
  // 搜索页是 SEO 落地页，结果缓存 5 分钟（数据缓存 key 带 q，不同关键词分开缓存）
  return http.get<Goods[]>('/search', { params: { q: keyword }, next: { revalidate: 300, tags: ['search'] } })
}

/** 搜索联想词：输入框每输入一个字调用一次，实时，不缓存 */
export async function suggest(keyword: string): Promise<string[]> {
  if (env.USE_MOCK) {
    const kw = keyword.toLowerCase()
    await new Promise((r) => setTimeout(r, 150 + Math.random() * 300)) // 模拟网络延迟，方便观察"取消上一次"
    return GOODS.map((g) => g.title).filter((t) => t.toLowerCase().includes(kw)).slice(0, 8)
  }
  return http.get<string[]>('/search/suggest', { params: { q: keyword }, cache: 'no-store' })
}
