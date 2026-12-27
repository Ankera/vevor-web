import { Link } from '@/components/Link'
import { href } from '@/config/routes'
import type { VariantGroup } from '@/types/goods'

/**
 * 规格选择：每个选项是一个链接，跳到对应的商品页（线上就是这样，不用 ?sku= 参数）。
 * 无障碍：当前选项 aria-current；缺货选项仍可点击（跳过去看详情），但标注 Out of Stock。
 */
export function Variants({ groups }: { groups: VariantGroup[] }) {
  return (
    <div className="variants">
      {groups.map((g) => {
        const current = g.options.find((o) => o.selected)
        return (
          <div key={g.name} className="variant-group" role="group" aria-label={g.name}>
            <p className="variant-name">
              {g.name}: <strong>{current?.label}</strong>
            </p>
            <ul className="variant-options">
              {g.options.map((o) => (
                <li key={o.label}>
                  <Link
                    href={href.goods(o.goods)}
                    className={['variant-option', o.selected && 'is-selected', !o.available && 'is-unavailable'].filter(Boolean).join(' ')}
                    aria-current={o.selected ? 'true' : undefined}
                  >
                    {o.label}
                    {!o.available && <span className="visually-hidden"> (Out of Stock)</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}
