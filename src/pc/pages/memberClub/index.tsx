import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Member Club（PC）—— 占位，待开发。线上 URL：/vevor-plus/describe */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="memberClub" title="Member Club" pattern="/vevor-plus/describe" platform="pc" params={params} query={query} />
}
