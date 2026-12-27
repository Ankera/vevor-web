/**
 * 结构化数据（schema.org JSON-LD），服务端渲染进 HTML，搜索引擎用来展示价格、评分、面包屑。
 * 转义 < 防止数据里的 </script> 提前结束标签。
 */
export function JsonLd({ data }: { data: object | object[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
}
