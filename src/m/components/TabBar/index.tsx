import { Link } from '@/components/Link'
import { href } from '@/config/routes'

/** M 私有：底部 TabBar */
export default function TabBar() {
  return (
    <nav className="m-tabbar">
      <Link href={href.home()}>Home</Link>
      <Link href={href.categories()}>Category</Link>
      <Link href={href.account()}>Account</Link>
      <Link href={href.me()}>Me</Link>
    </nav>
  )
}
