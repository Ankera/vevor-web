import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Best Sellers（PC）—— 占位，待开发。线上 URL：/best-sellers */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="bestSellers" title="Best Sellers" pattern="/best-sellers" platform="pc" params={params} query={query} />
}
