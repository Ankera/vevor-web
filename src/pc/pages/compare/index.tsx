import { PlatformBadge } from '@/components/PlatformBadge'
import { Price } from '@/components/Price'
import type { Goods } from '@/types/goods'

/** 只有 PC 端有的页面：商品对比 */
export default function Compare({ items }: { items: Goods[] }) {
  return (
    <section>
      <h1>Compare <PlatformBadge platform="pc" /></h1>
      <p>只有 PC 有此页面；手机访问返回 404。</p>
      <table cellPadding={8}>
        <tbody>
          {items.map((g) => (
            <tr key={g.id}><td>{g.title}</td><td><Price value={g.price} /></td></tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
