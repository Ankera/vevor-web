import { Link } from '@/components/Link'
import { href } from '@/config/routes'
import { PlatformBadge } from '@/components/PlatformBadge'

export default function Register() {
  return (
    <section>
      <h1>Register <PlatformBadge platform="m" /></h1>
      <form className="form">
        <input type="email" placeholder="Email" />
        <input type="password" placeholder="Password" />
        <button type="submit">Create account</button>
      </form>
      <p><Link href={href.login()}>Sign in</Link></p>
    </section>
  )
}
