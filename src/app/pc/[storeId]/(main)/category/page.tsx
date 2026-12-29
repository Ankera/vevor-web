/**
 * 页面：全部分类（PC）
 * 对外 URL：/category
 * 渲染：ISR（3600 秒）—— 分类树很少变化
 */
import { categoriesMetadata, loadCategories } from '@/loaders/categories'
import Categories from '@/pc/pages/categories'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const revalidate = 3600
export const metadata = categoriesMetadata

export default async function Page() {
  return <Categories {...await loadCategories()} />
}
