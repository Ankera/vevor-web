import { Link } from '@/components/Link'
import { href } from '@/config/routes'

/** 404（带主站页头页脚） */
export default function NotFound() {
  return (
    <section>
      <h1>404 · Page not found</h1>
      <p><Link href={href.home()}>Back to home</Link></p>
    </section>
  )
}
