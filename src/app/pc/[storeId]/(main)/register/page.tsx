/**
 * 页面：Register（PC）
 * 对外 URL：/register
 * 渲染：SSG —— 与用户无关，构建时生成
 */
import { registerMetadata } from '@/loaders/static'
import Register from '@/pc/pages/register'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-static'
export const metadata = registerMetadata

export default function Page() {
  return <Register />
}
