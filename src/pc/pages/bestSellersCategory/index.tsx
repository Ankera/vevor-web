import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Best Sellers by Category（PC）—— 占位，待开发。线上 URL：/best-sellers/:slug-c_:id(\d+) */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="bestSellersCategory" title="Best Sellers by Category" pattern="/best-sellers/:slug-c_:id(\\d+)" platform="pc" params={params} query={query} />
}
