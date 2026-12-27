import { Link } from '@/components/Link'
import { href } from '@/config/routes'
import { PlatformBadge } from '@/components/PlatformBadge'
import { LoginForm } from '@/components/LoginForm'

export default function Login() {
  return (
    <section>
      <h1>Sign in <PlatformBadge platform="m" /></h1>
      <LoginForm />
      <p><Link href={href.register()}>Create an account</Link></p>
    </section>
  )
}
