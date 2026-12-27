import { RoutePlaceholder } from '@/components/RoutePlaceholder'

type Props = { params?: Record<string, string>; query?: Record<string, string | string[] | undefined> }

/** Product Manual（PC）—— 占位，待开发。线上 URL：/pages/contact-us/:code */
export default function View({ params, query }: Props) {
  return <RoutePlaceholder name="staticPageManual" title="Product Manual" pattern="/pages/contact-us/:code" platform="pc" params={params} query={query} />
}
