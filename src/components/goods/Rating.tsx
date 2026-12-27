import { Link } from '@/components/Link'

/** 评分：4.4 ★ 76 Reviews（链接到评价页） */
export function Rating({ value, count, href }: { value: number; count: number; href: string }) {
  const pct = Math.max(0, Math.min(100, (value / 5) * 100))
  return (
    <Link href={href} className="rating" aria-label={`Rated ${value} out of 5, ${count} reviews`}>
      <span className="rating-value">{value.toFixed(1)}</span>
      <span className="rating-stars" aria-hidden="true">
        <span className="rating-stars-fill" style={{ width: `${pct}%` }} />
      </span>
      <span className="rating-count">{count} Reviews</span>
    </Link>
  )
}
