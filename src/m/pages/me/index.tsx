import { Link } from '@/components/Link'
import { PlatformBadge } from '@/components/PlatformBadge'
import { href } from '@/config/routes'
import type { User } from '@/types/user'

/** 只有 M 端有的页面：个人中心（电脑访问返回 404） */
export default function Me({ user }: { user: User | null }) {
  return (
    <section>
      <h1>Me <PlatformBadge platform="m" /></h1>
      {user ? (
        <p>Hi, {user.name} ({user.email})</p>
      ) : (
        <ul>
          <li><Link href={href.login()}>Sign in</Link></li>
          <li><Link href={href.register()}>Register</Link></li>
        </ul>
      )}
    </section>
  )
}
