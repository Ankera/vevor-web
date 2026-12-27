import { PlatformBadge } from '@/components/PlatformBadge'
import GoodsCard from '@/pc/components/GoodsCard'
import type { Category as CategoryItem, Goods } from '@/types/goods'

export default function Category({ category, items }: { category: CategoryItem; items: Goods[] }) {
  return (
    <section>
      <h1>{category.name} <PlatformBadge platform="pc" /></h1>
      <p>{items.length} items</p>
      <div className="grid">
        {items.map((g) => <GoodsCard key={g.id} goods={g} />)}
      </div>
    </section>
  )
}
