/**
 * 页面：首页（PC）
 * 对外 URL：/
 * 渲染：ISR —— 每 300 秒在后台重新生成；运营发布后也可调 /api/revalidate 立即更新
 */
import { loadHome } from '@/loaders/home'
import Home from '@/pc/pages/home'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const revalidate = 300

export default async function Page() {
  return <Home {...await loadHome()} />
}
