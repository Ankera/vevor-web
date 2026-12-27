import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Your Orders（M）—— 占位，待开发。线上 URL：/user/myorder */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="userOrders" title="Your Orders" pattern="/user/myorder" platform="m" params={params} query={query} />
}
