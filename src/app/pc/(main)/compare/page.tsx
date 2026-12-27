/**
 * 页面：商品对比（只有 PC）
 * 对外 URL：/compare —— 路由表 platforms: ['pc']，app/m 下没有这个页面，手机访问 → M 端 404
 * 渲染：ISR（600 秒）
 */
import type { Metadata } from 'next'
import { listGoods } from '@/services/goods'
import Compare from '@/pc/pages/compare'

export const revalidate = 600
export const metadata: Metadata = { title: 'Compare' }

export default async function Page() {
  return <Compare items={await listGoods()} />
}
