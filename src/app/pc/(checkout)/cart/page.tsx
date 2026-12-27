/**
 * 页面：Shopping Cart（PC）
 * 对外 URL：/cart
 * 渲染：SSG 骨架 + CSR 数据（布局组 checkout：交易页头页脚）
 */
import { cartMetadata } from '@/loaders/static'
import Cart from '@/pc/pages/cart'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-static'
export const metadata = cartMetadata

export default function Page() {
  return <Cart />
}
