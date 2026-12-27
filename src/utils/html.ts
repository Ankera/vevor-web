/**
 * 清洗 Java 返回的富文本 HTML（商品描述等），防止 XSS。
 *
 * ⚠️ 这是基础版：去掉 script/style/iframe/object/embed/form、所有 on* 事件属性、javascript: / data: 链接。
 * 上线前建议换成成熟的库（sanitize-html 或 isomorphic-dompurify），按白名单保留标签和属性；
 * 并和 Java 确认描述内容是否经过后台审核。
 */
const BLOCKED_TAGS = ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'link', 'meta', 'base']

export function sanitizeHtml(html: string): string {
  let out = html
  for (const tag of BLOCKED_TAGS) {
    out = out.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), '')
    out = out.replace(new RegExp(`<\\/?${tag}\\b[^>]*>`, 'gi'), '')
  }
  // on* 事件属性
  out = out.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  // javascript: / vbscript: / data:（图片以外）链接
  out = out.replace(/\s+(href|src|xlink:href|action|formaction)\s*=\s*("|')\s*(javascript|vbscript|data(?!:image\/(png|jpe?g|gif|webp);))[^"']*\2/gi, '')
  return out
}
