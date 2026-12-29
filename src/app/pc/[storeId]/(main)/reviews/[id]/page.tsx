/**
 * 页面：Customer Reviews（PC）—— 从线上探测到的路由，占位待开发
 * 对外 URL：/reviews/:slug-p_:id(\d+).html（查询参数白名单：rate, onlySku, source, type, sort, page）
 * 渲染：SSR（读取查询参数：rate, onlySku, source, type, sort, page）
 */
import type { Metadata } from 'next'
import View from '@/pc/pages/reviews'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Customer Reviews' }

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <View params={await params} query={await searchParams} />
}
