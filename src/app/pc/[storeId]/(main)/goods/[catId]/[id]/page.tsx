/**
 * 页面：商品详情（PC）
 * 对外 URL：/:catSlug-c_:catId/:slug-p_:id
 *          /diesel-heater-c_10321/vevor-diesel-air-heater-...-p_010918716540
 * 参数：路由表 page = '/goods/[catId]/[id]'，所以 params 里有 catId 和 id
 * 渲染：ISR（300 秒）—— 不预生成，首次访问时生成并缓存；Java 改价/下架时调 /api/revalidate
 *       库存是实时数据，页面里用 <StockStatus>（CSR）单独请求
 */
import { goodsMetadata, loadGoodsPage, type GoodsParams } from '@/loaders/goods'
import { JsonLd } from '@/components/JsonLd'
import Goods from '@/pc/pages/goods'

// ⚠️ 渲染配置与 app/m/ 下同一页面保持一致（pnpm check:routes 会校验）
export const revalidate = 300
export function generateStaticParams() {
  return []
}

type Props = { params: Promise<GoodsParams> }

export async function generateMetadata({ params }: Props) {
  return goodsMetadata(await params)
}

export default async function Page({ params }: Props) {
  const p = await params
  const { goods, jsonLd } = await loadGoodsPage(p)
  return (
    <>
      <JsonLd data={jsonLd} />
      <Goods goods={goods} />
    </>
  )
}
