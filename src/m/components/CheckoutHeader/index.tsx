import { Link } from '@/components/Link'
import { href } from '@/config/routes'

/** M 购物车 / 结算页头：返回 + 标题，没有搜索 */
export default function CheckoutHeader({ title = 'Checkout' }: { title?: string }) {
  return (
    <header className="m-header m-checkout-header">
      <Link href={href.home()} className="logo">VEVOR</Link>
      <span className="meta">{title} · Secure</span>
    </header>
  )
}
