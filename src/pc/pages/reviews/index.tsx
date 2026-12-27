import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Customer Reviews（PC）—— 占位，待开发。线上 URL：/reviews/:slug-p_:id(\d+).html */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="reviews" title="Customer Reviews" pattern="/reviews/:slug-p_:id(\\d+).html" platform="pc" params={params} query={query} />
}
