import { sanitizeHtml } from '@/utils'

/** 商品富文本描述：Java 返回的 HTML 先清洗再渲染（服务端，进 HTML，SEO 可见） */
export function Description({ html }: { html: string }) {
  return <div className="goods-description" dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />
}
