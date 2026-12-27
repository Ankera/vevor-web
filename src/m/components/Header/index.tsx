import { HeaderAccount } from '@/components/HeaderAccount'
import { Link } from '@/components/Link'
import { SearchBox } from '@/components/SearchBox'
import { href } from '@/config/routes'

/** M 主站页头：Logo、登录状态 + 购物车（CSR）、搜索框；分类菜单后续用 Drawer（左侧抽屉） */
export default function Header() {
  return (
    <header className="m-header">
      <div className="m-header-row">
        <Link href={href.home()} className="logo">VEVOR</Link>
        <HeaderAccount />
      </div>
      <SearchBox className="m-search" />
    </header>
  )
}
