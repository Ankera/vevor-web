import 'server-only'
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { cache } from 'react'
import { env } from '@/config/env'
import { href } from '@/config/routes'
import { getGoods } from '@/services/goods'
import type { GoodsDetail } from '@/types/goods'

export type GoodsParams = { catId: string; id: string }

const load = cache(async (id: string) => getGoods(id))
const abs = (path: string) => `${env.SITE_URL}${path}`

/**
 * SEO：线上 title / description 与 H1 不同（"VEVOR Portable Diesel-Fired Heater – 12-24V, 1.98 Gal Tank"），
 * 由 Java 的 seoTitle / seoDescription 提供，没有时退回商品标题。
 */
export async function goodsMetadata({ id }: GoodsParams): Promise<Metadata> {
  const goods = await load(id)
  if (!goods) return {}
  const url = href.goods(goods)
  const title = goods.seoTitle ?? goods.title
  const description = goods.seoDescription ?? goods.bullets[0] ?? goods.title
  const images = goods.images.filter((i) => i.url).slice(0, 4).map((i) => ({ url: i.url, alt: i.alt }))
  return {
    title: { absolute: title }, // 不套 "%s | VEVOR" 模板（seoTitle 已经带品牌）
    description,
    alternates: { canonical: url }, // 带 utm 等参数访问也指向无参数 URL
    openGraph: { type: 'website', url, title, description, images, siteName: 'VEVOR' },
    twitter: { card: 'summary_large_image', title, description, images: images.map((i) => i.url) },
  }
}

/** 商品详情数据；商品不存在 → 404；URL 里的分类不对（商品换了分类、旧链接）→ 301 到正确 URL */
export async function loadGoodsPage({ catId, id }: GoodsParams) {
  const goods = await load(id)
  if (!goods) notFound()
  if (goods.category.id !== catId) permanentRedirect(href.goods(goods))
  return { goods, jsonLd: goodsJsonLd(goods) }
}

/**
 * 结构化数据：Product + Offer + AggregateRating + BreadcrumbList
 * Google 搜索结果据此显示价格、库存、评分、面包屑。价格和库存状态必须与页面一致。
 */
export function goodsJsonLd(g: GoodsDetail): object[] {
  const url = abs(href.goods(g))
  const product: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: g.title,
    sku: g.skuCode,
    mpn: g.specs.find((s) => /model/i.test(s.name))?.value,
    brand: { '@type': 'Brand', name: g.brand },
    description: g.seoDescription ?? g.bullets.join(' '),
    image: g.images.filter((i) => i.url).map((i) => i.url),
    url,
    offers: {
      '@type': 'Offer',
      url,
      price: g.price.toFixed(2),
      priceCurrency: g.currency,
      availability: g.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
  }
  if (g.rating && g.rating.count > 0) {
    product.aggregateRating = { '@type': 'AggregateRating', ratingValue: g.rating.value, reviewCount: g.rating.count }
  }
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: abs(href.home()) },
      ...g.breadcrumb.map((c, i) => ({ '@type': 'ListItem', position: i + 2, name: c.name, item: abs(href.category(c)) })),
    ],
  }
  return [product, breadcrumb]
}
