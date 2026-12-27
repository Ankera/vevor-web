import type { MetadataRoute } from 'next'
import { env } from '@/config/env'

/**
 * /robots.txt —— 多站点接入后按 Host 输出各站点自己的 sitemap 地址
 * test / pre 环境禁止所有爬虫（避免测试站被收录、和正式站抢排名）；另外 proxy 会加 X-Robots-Tag: noindex
 */
export default function robots(): MetadataRoute.Robots {
  if (!env.INDEXABLE) return { rules: [{ userAgent: '*', disallow: '/' }] }
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/account', '/me', '/user/', '/cart', '/checkout'] }] /* /s/ 搜索页是 SEO 落地页，允许收录 */,
    sitemap: `${env.SITE_URL}/sitemap.xml`,
  }
}
