import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Daily Deals（M）—— 占位，待开发。线上 URL：/daily-deals */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="dailyDeals" title="Daily Deals" pattern="/daily-deals" platform="m" params={params} query={query} />
}
