import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** DIY Projects & Ideas（M）—— 占位，待开发。线上 URL：/diy-ideas */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="diyIdeas" title="DIY Projects & Ideas" pattern="/diy-ideas" platform="m" params={params} query={query} />
}
