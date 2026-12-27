import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** New Arrivals（M）—— 占位，待开发。线上 URL：/new */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="newArrivals" title="New Arrivals" pattern="/new" platform="m" params={params} query={query} />
}
