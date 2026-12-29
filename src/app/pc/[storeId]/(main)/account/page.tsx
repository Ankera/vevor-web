/**
 * 页面：个人中心（PC）
 * 对外 URL：/account
 * 渲染：SSG 骨架 + CSR 数据（资料、订单、地址、优惠券在浏览器里请求 /api/bff/user/*）
 */
import { accountMetadata } from '@/loaders/static'
import Account from '@/pc/pages/account'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-static'
export const metadata = accountMetadata

export default function Page() {
  return <Account />
}
