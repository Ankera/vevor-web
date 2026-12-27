import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Your Account（PC）—— 占位，待开发。线上 URL：/user/index */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="userIndex" title="Your Account" pattern="/user/index" platform="pc" params={params} query={query} />
}
