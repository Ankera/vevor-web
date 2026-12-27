import 'server-only'
import type { Metadata } from 'next'
import { permanentRedirect } from 'next/navigation'
import { href } from '@/config/routes'
import { searchGoods } from '@/services/search'
import { keywordFromSlug, keywordToSlug } from '@/utils'

export type SearchParams = { keyword: string }

/**
 * 搜索页是 SEO 落地页（线上商品页底部 "Recommended Searches" 链到 /s/small-electric-space-heater）：
 *   - URL 用连字符 slug：/s/small-electric-space-heater（不是 /s/small%20electric%20space%20heater）
 *   - 不规范的写法（大小写、空格、%20）301 到规范 slug，避免同一个词多个 URL
 *   - 有结果的允许收录，0 结果的 noindex（避免大量空页面被收录）
 */
export async function searchMetadata({ keyword: raw }: SearchParams): Promise<Metadata> {
  const keyword = keywordFromSlug(raw)
  const items = await searchGoods(keyword)
  const title = keyword.replace(/\b\w/g, (c) => c.toUpperCase())
  return {
    title,
    description: `Shop ${keyword} at VEVOR. ${items.length} products with great prices and fast shipping.`,
    alternates: { canonical: href.search(keyword) },
    robots: items.length ? undefined : { index: false, follow: true },
  }
}

export async function loadSearch({ keyword: raw }: SearchParams) {
  const keyword = keywordFromSlug(raw)
  // 规范化：/s/Ice%20Maker、/s/ice_maker → /s/ice-maker
  if (decodeURIComponent(raw) !== keywordToSlug(keyword)) permanentRedirect(href.search(keyword))
  return { keyword, items: await searchGoods(keyword) }
}
