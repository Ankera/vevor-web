/**
 * 页面：Checkout（PC）
 * 对外 URL：/checkout
 * 渲染：SSG 骨架 + CSR 数据（布局组 checkout：交易页头页脚）
 */
import { checkoutMetadata } from '@/loaders/static'
import Checkout from '@/pc/pages/checkout'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-static'
export const metadata = checkoutMetadata

export default function Page() {
  return <Checkout />
}
