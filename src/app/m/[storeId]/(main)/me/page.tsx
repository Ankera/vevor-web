/**
 * 页面：我的（只有 M）
 * 对外 URL：/me —— 路由表 platforms: ['m']，app/pc 下没有这个页面，电脑访问 → PC 端 404
 * 渲染：SSR —— 内容因用户而异（读取登录 cookie），每次请求渲染，不缓存
 */
import type { Metadata } from 'next'
import { getCurrentUser } from '@/services/user'
import Me from '@/m/pages/me'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Me', robots: { index: false } }

export default async function Page() {
  return <Me user={await getCurrentUser()} />
}
