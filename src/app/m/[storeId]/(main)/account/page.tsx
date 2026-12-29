/**
 * 页面：个人中心（M）
 * 对外 URL：/account
 * 渲染：SSG 骨架 + CSR 数据（资料、订单、地址、优惠券在浏览器里请求 /api/bff/user/*）
 */
import { accountMetadata } from '@/loaders/static'
import Account from '@/m/pages/account'

// ⚠️ 渲染配置与 app/pc/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-static'
export const metadata = accountMetadata

export default function Page() {
  return <Account />
}
