/**
 * 页面：Inspiration（PC）—— 从线上探测到的路由，占位待开发
 * 对外 URL：/videos
 * 渲染：SSG（占位）
 */
import type { Metadata } from 'next'
import View from '@/pc/pages/videos'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-static'
export const metadata: Metadata = { title: 'Inspiration' }

export default async function Page() {
  return <View  />
}
