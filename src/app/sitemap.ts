import type { MetadataRoute } from 'next'
import { env } from '@/config/env'
import { href } from '@/config/routes'
import { getCategories } from '@/services/category'
import { listGoods } from '@/services/goods'

/**
 * /sitemap.xml —— 每小时重新生成一次。
 * 商品量大（超过 5 万条）时改用 generateSitemaps() 分片，数据来自 Java 的分页接口。
 */
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [categories, goods] = await Promise.all([getCategories(), listGoods()])
  const url = (path: string) => `${env.SITE_URL}${path}`
  return [
    { url: url(href.home()), changeFrequency: 'daily', priority: 1 },
    { url: url(href.categories()), changeFrequency: 'weekly', priority: 0.6 },
    ...categories.map((c) => ({ url: url(href.category(c)), changeFrequency: 'daily' as const, priority: 0.8 })),
    ...goods.map((g) => ({ url: url(href.goods(g)), changeFrequency: 'daily' as const, priority: 0.9 })),
  ]
}
