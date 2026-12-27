import { Link } from '@/components/Link'
import { PlatformBadge } from '@/components/PlatformBadge'
import { href } from '@/config/routes'

/** Shopping Cart demo：交易页头页脚（另一套 header / footer） */
export default function Cart() {
  return (
    <section>
      <h1>Shopping Cart <PlatformBadge platform="m" /></h1>
      <p className="meta">这里使用 checkout 布局：没有搜索框和导航，没有底部 TabBar。</p>
      <p><Link href={href.checkout()}>Proceed to checkout</Link></p>
    </section>
  )
}
