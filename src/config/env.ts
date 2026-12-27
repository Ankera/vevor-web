/**
 * 环境变量（仅服务端读取）。
 *
 * mock 规则：
 *   - 显式 USE_MOCK=true → 用 mock
 *   - 开发环境（pnpm dev）没配 JAVA_API_BASE_URL → 自动用 mock，方便本地开发
 *   - 生产环境（pnpm build / start）没配 JAVA_API_BASE_URL 又没写 USE_MOCK=true → 不用 mock，请求直接报错
 *     防止线上配置漏了，悄悄给用户展示假数据
 */
const JAVA_API_BASE_URL = process.env.JAVA_API_BASE_URL ?? ''

/** 部署环境：local（本地）| test（测试）| pre（预发）| prod（生产）。见 docs/env.md */
export type AppEnv = 'local' | 'test' | 'pre' | 'prod'
const APP_ENV = (['test', 'pre', 'prod'].includes(process.env.APP_ENV ?? '') ? process.env.APP_ENV : 'local') as AppEnv
const isProd = process.env.NODE_ENV === 'production'

export const env = {
  APP_ENV,
  /** 只有生产环境允许搜索引擎收录 */
  INDEXABLE: APP_ENV === 'prod',
  JAVA_API_BASE_URL,
  USE_MOCK: process.env.USE_MOCK === 'true' || (!isProd && !JAVA_API_BASE_URL),
  TOKEN_COOKIE: 'vv_token',
  /** Java / 运营后台调用 /api/revalidate 时携带的密钥 */
  REVALIDATE_SECRET: process.env.REVALIDATE_SECRET ?? '',
  /** 站点根地址，用于 sitemap、robots、canonical（多站点接入后改为按站点取） */
  SITE_URL: process.env.SITE_URL ?? 'https://www.vevor.com',
}
