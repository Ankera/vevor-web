/**
 * 页面：组件演示（PC）—— 表单、Modal、Drawer。上线前可删除（路由表 ui）
 * 对外 URL：/ui
 * 渲染：SSG
 */
import { uiMetadata } from '@/loaders/static'
import Ui from '@/pc/pages/ui'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const dynamic = 'force-static'
export const metadata = uiMetadata

export default function Page() {
  return <Ui />
}
