import { Link } from '@/components/Link'
import { href } from '@/config/routes'
import type { Category } from '@/types/goods'

/** 面包屑（结构化数据 BreadcrumbList 在 loaders/goods.ts 里生成） */
export function Breadcrumb({ items, current }: { items: Category[]; current?: string }) {
  return (
    <nav aria-label="Breadcrumb" className="breadcrumb">
      <ol>
        <li><Link href={href.home()}>Home</Link></li>
        {items.map((c) => (
          <li key={c.id}><Link href={href.category(c)}>{c.name}</Link></li>
        ))}
        {current && <li aria-current="page" className="breadcrumb-current">{current}</li>}
      </ol>
    </nav>
  )
}
