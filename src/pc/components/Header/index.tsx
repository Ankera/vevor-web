import { HeaderAccount } from '@/components/HeaderAccount'
import { Link } from '@/components/Link'
import { SearchBox } from '@/components/SearchBox'
import { SiteSelector } from '@/components/SiteSelector'
import { href } from '@/config/routes'

/**
 * PC 主站页头（参照线上）：Logo、配送地址、搜索框、站点/语言/币种、登录状态 + 购物车（CSR），
 * 第二行：分类入口、Deals、Best Sellers、New、Clearance。
 *
 * ⚠️ 线上把完整的多级分类菜单（几千个链接）直接写进每个页面的 HTML，首页 HTML 超过 1MB。
 *   新项目：HTML 里只放一、二级分类；更深层级在用户展开菜单时再加载（或放到 /category 页），见 docs/gap.md。
 */
export default function Header() {
  return (
    <header className="pc-header">
      <div className="pc-container pc-header-inner">
        <Link href={href.home()} className="logo">VEVOR</Link>
        <span className="meta header-deliver">Delivery to …（邮编，CSR 待补）</span>
        <SearchBox className="pc-search" />
        <SiteSelector />
        <HeaderAccount />
      </div>
      <nav className="pc-container pc-nav" aria-label="Main">
        <Link href={href.categories()}>Categories</Link>
        <Link href={href.dailyDeals()}>Deals</Link>
        <Link href={href.bestSellers()}>Best Sellers</Link>
        <Link href={href.newArrivals()}>New</Link>
        <Link href={href.clearance()}>Clearance</Link>
        <Link href={href.videos()}>Inspiration &amp; DIY</Link>
        <Link href={href.memberClub()}>Member Club</Link>
        <Link href={href.compare()}>Compare</Link>
      </nav>
    </header>
  )
}
