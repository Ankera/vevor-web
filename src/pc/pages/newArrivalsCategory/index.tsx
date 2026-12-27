import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** New by Category（PC）—— 占位，待开发。线上 URL：/new/:slug-c_:id(\d+) */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="newArrivalsCategory" title="New by Category" pattern="/new/:slug-c_:id(\\d+)" platform="pc" params={params} query={query} />
}
