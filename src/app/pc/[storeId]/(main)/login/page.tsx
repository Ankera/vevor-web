/**
 * 页面：Sign in（PC）
 * 对外 URL：/login
 * 渲染：SSG —— 与用户无关，构建时生成；表单走 BFF 接口
 */
import { loginMetadata } from '@/loaders/static'
import Login from '@/pc/pages/login'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-static'
export const metadata = loginMetadata

export default function Page() {
  return <Login />
}
