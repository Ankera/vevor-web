import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Clearance（PC）—— 占位，待开发。线上 URL：/clearance */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="clearance" title="Clearance" pattern="/clearance" platform="pc" params={params} query={query} />
}
