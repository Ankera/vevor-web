import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Inspiration（PC）—— 占位，待开发。线上 URL：/videos */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="videos" title="Inspiration" pattern="/videos" platform="pc" params={params} query={query} />
}
