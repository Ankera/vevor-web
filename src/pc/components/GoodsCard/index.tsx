import { Link } from '@/components/Link'
import { Price } from '@/components/Price'
import type { Goods } from '@/types/goods'
import { href } from '@/config/routes'

/** PC 私有：商品卡片 */
export default function GoodsCard({ goods }: { goods: Goods }) {
  return (
    <Link href={href.goods(goods)} className="card">
      <div className="card-img" />
      <div>{goods.title}</div>
      <Price value={goods.price} />
    </Link>
  )
}
