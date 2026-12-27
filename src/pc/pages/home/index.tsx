import { Link } from '@/components/Link'
import { PlatformBadge } from '@/components/PlatformBadge'
import { href } from '@/config/routes'
import Icon from '@/pc/components/Icon'
import type { Category, Goods } from '@/types/goods'

export default function Home({ categories, goods }: { categories: Category[]; goods: Goods[] }) {
  return (
    <section>
      <h1>Hello VEVOR <PlatformBadge platform="pc" /></h1>
      <p className="home-icon"><Icon name="icon-month_warranty_36" /> icon-month_warranty_36</p>
      <h2>Categories</h2>
      <ul>
        {categories.map((c) => <li key={c.id}><Link href={href.category(c)}>{href.category(c)}</Link></li>)}
      </ul>
      <h2>Goods</h2>
      <ul>
        {goods.map((g) => <li key={g.id}><Link href={href.goods(g)}>{href.goods(g)}</Link></li>)}
      </ul>
      <p><Link href={href.search('heater')}>{href.search('heater')}</Link></p>
    </section>
  )
}
