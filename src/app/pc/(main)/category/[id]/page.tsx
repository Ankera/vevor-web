/**
 * 页面：分类商品列表（PC）
 * 对外 URL：/:slug-c_:id（如 /diesel-heater-c_10321）
 * 渲染：ISR（600 秒）—— 不预生成，某个分类第一次被访问时生成并缓存
 */
import { categoryMetadata, loadCategoryPage, type CategoryParams } from '@/loaders/category'
import Category from '@/pc/pages/category'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const revalidate = 600
export function generateStaticParams() {
  return [] // 不预生成，首次访问时生成后缓存
}

type Props = { params: Promise<CategoryParams> }

export async function generateMetadata({ params }: Props) {
  return categoryMetadata(await params)
}

export default async function Page({ params }: Props) {
  return <Category {...await loadCategoryPage(await params)} />
}
