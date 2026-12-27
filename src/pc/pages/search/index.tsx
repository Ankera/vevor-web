import { PlatformBadge } from '@/components/PlatformBadge'
import GoodsCard from '@/pc/components/GoodsCard'
import type { Goods } from '@/types/goods'

export default function Search({ keyword, items }: { keyword: string; items: Goods[] }) {
  return (
    <section>
      <h1>Search “{keyword}” <PlatformBadge platform="pc" /></h1>
      <p>{items.length} results</p>
      <div className="grid">
        {items.map((g) => <GoodsCard key={g.id} goods={g} />)}
      </div>
    </section>
  )
}
