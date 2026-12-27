import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Daily Deals by Category（PC）—— 占位，待开发。线上 URL：/daily-deals/:slug-c_:id(\d+) */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="dailyDealsCategory" title="Daily Deals by Category" pattern="/daily-deals/:slug-c_:id(\\d+)" platform="pc" params={params} query={query} />
}
