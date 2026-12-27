/**
 * 页面：Your Account（PC）—— 从线上探测到的路由，占位待开发
 * 对外 URL：/user/index
 * 渲染：SSG 骨架 + CSR 数据（个人页，CDN 不缓存）
 */
import type { Metadata } from 'next'
import View from '@/pc/pages/userIndex'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-static'
export const metadata: Metadata = { title: 'Your Account', robots: { index: false } }

export default async function Page() {
  return <View  />
}
