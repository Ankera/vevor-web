import { Link } from '@/components/Link'
import { href } from '@/config/routes'

/** PC 购物车 / 结算页头：只有 Logo 和安全支付提示，没有搜索和导航（减少流失） */
export default function CheckoutHeader() {
  return (
    <header className="pc-header pc-checkout-header">
      <div className="pc-container pc-header-inner">
        <Link href={href.home()} className="logo">VEVOR</Link>
        <span className="meta">Secure Checkout</span>
      </div>
    </header>
  )
}
