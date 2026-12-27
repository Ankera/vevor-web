/**
 * 页面：搜索结果（PC）
 * 对外 URL：/s/:keyword
 * 渲染：ISR（300 秒）—— 搜索页是 SEO 落地页（/s/small-electric-space-heater），首次访问生成并缓存；
 *       不同关键词各一份，冷门词在 Redis 里按 LRU 淘汰
 */
import { loadSearch, searchMetadata, type SearchParams } from '@/loaders/search'
import Search from '@/pc/pages/search'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const revalidate = 300
export function generateStaticParams() {
  return []
}

type Props = { params: Promise<SearchParams> }

export async function generateMetadata({ params }: Props) {
  return searchMetadata(await params)
}

export default async function Page({ params }: Props) {
  return <Search {...await loadSearch(await params)} />
}
