import { Link } from '@/components/Link'
import { href } from '@/config/routes'
import { PlatformBadge } from '@/components/PlatformBadge'
import { LoginForm } from '@/components/LoginForm'

export default function Login() {
  return (
    <section>
      <h1>Sign in <PlatformBadge platform="pc" /></h1>
      <LoginForm />
      <p>No account? <Link href={href.register()}>Register</Link></p>
    </section>
  )
}
