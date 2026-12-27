/**
 * 页面：Clearance（PC）—— 从线上探测到的路由，占位待开发
 * 对外 URL：/clearance
 * 渲染：SSG（占位）
 */
import type { Metadata } from 'next'
import View from '@/pc/pages/clearance'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-static'
export const metadata: Metadata = { title: 'Clearance' }

export default async function Page() {
  return <View  />
}
