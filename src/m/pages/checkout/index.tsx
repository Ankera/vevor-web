import { Link } from '@/components/Link'
import { PlatformBadge } from '@/components/PlatformBadge'
import { href } from '@/config/routes'

/** Checkout demo：交易页头页脚（另一套 header / footer） */
export default function Checkout() {
  return (
    <section>
      <h1>Checkout <PlatformBadge platform="m" /></h1>
      <p className="meta">这里使用 checkout 布局：没有搜索框和导航，没有底部 TabBar。</p>
      <p><Link href={href.cart()}>Back to cart</Link></p>
    </section>
  )
}
