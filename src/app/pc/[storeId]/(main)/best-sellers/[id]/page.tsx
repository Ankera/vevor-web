/**
 * 页面：Best Sellers by Category（PC）—— 从线上探测到的路由，占位待开发
 * 对外 URL：/best-sellers/:slug-c_:id(\d+)
 * 渲染：ISR 600 秒（占位），首次访问生成
 */
import type { Metadata } from 'next'
import View from '@/pc/pages/bestSellersCategory'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const revalidate = 600
export function generateStaticParams() {
  return []
}
export const metadata: Metadata = { title: 'Best Sellers by Category' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <View params={await params} />
}
