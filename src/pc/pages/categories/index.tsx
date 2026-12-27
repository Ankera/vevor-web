import { Link } from '@/components/Link'
import { PlatformBadge } from '@/components/PlatformBadge'
import { href } from '@/config/routes'
import type { Category } from '@/types/goods'

export default function Categories({ categories }: { categories: Category[] }) {
  return (
    <section>
      <h1>All Categories <PlatformBadge platform="pc" /></h1>
      <div className="grid">
        {categories.map((c) => (
          <Link key={c.id} href={href.category(c)} className="card">{c.name}</Link>
        ))}
      </div>
    </section>
  )
}
