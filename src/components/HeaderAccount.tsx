'use client'

import { Link } from '@/components/Link'
import { href } from '@/config/routes'
import { useUserBrief } from '@/hooks/useAccount'
import { useCartCount } from '@/hooks/useCartCount'

/**
 * 页头的登录状态和购物车数量（线上："Hello, Sign in  Account & Order"、购物车角标）。
 * 必须 CSR：如果在服务端读 cookie 渲染，所有页面都会变成动态，整页缓存和 CDN 缓存全部失效。
 * HTML 里先显示未登录状态，浏览器拿到数据后更新。
 */
export function HeaderAccount() {
  const { data: user } = useUserBrief()
  const { data: count } = useCartCount()
  return (
    <div className="header-account">
      <Link href={user ? href.userIndex() : href.login()} className="header-account-link">
        <span className="meta">Hello, {user ? user.name : 'Sign in'}</span>
        <strong>Account &amp; Order</strong>
      </Link>
      <Link href={href.cart()} className="header-cart" aria-label={`Cart, ${count ?? 0} items`}>
        Cart <span className="header-cart-count" aria-hidden="true">{count ?? 0}</span>
      </Link>
    </div>
  )
}
