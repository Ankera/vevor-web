import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Promotion（PC）—— 占位，待开发。线上 URL：/promotion/:slug-special-:id(\d+).html */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="promotion" title="Promotion" pattern="/promotion/:slug-special-:id(\\d+).html" platform="pc" params={params} query={query} />
}
