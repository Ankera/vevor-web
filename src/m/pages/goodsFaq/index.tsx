import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Questions and Answers（M）—— 占位，待开发。线上 URL：/goods/faq/inquiry */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="goodsFaq" title="Questions and Answers" pattern="/goods/faq/inquiry" platform="m" params={params} query={query} />
}
