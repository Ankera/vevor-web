import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Page（PC）—— 占位，待开发。线上 URL：/pages/:slug */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="staticPage" title="Page" pattern="/pages/:slug" platform="pc" params={params} query={query} />
}
