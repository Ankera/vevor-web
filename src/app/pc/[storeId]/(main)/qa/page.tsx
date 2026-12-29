/**
 * 页面：Questions and Answers（PC）—— 从线上探测到的路由，占位待开发
 * 对外 URL：/goods/faq/inquiry（查询参数白名单：goodSn, page）
 * 渲染：SSR（读取查询参数：goodSn, page）
 */
import type { Metadata } from 'next'
import View from '@/pc/pages/goodsFaq'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Questions and Answers' }

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <View query={await searchParams} />
}
