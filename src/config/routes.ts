import type { Platform } from '@/lib/platform'
import type { CdnTtl } from '@/lib/router/cdn'
import { buildPath } from '@/lib/router/pattern'
import { keywordToSlug } from '@/utils/string'

/**
 * 统一路由表：所有页面在这里登记，是路由的「单一事实来源」。
 *
 *   pattern    对外 URL 规则（用户和搜索引擎看到的），语法见 lib/router/pattern.ts
 *   page       内部页面路径，对应 app/pc|m/(<layout>)/<page>/page.tsx；静态路由可省略（= pattern）
 *              pattern 里的 :xxx 想在页面里拿到，就在 page 里写 [xxx]
 *   cdn        CDN（CloudFront）缓存时间：'30m'、'5m'、'1h'、'90s'、'none'（不缓存）
 *              proxy 会据此输出 Cache-Control: s-maxage=…，见 lib/router/cdn.ts
 *              注意：这是 CDN 缓存；页面文件里的 revalidate 是 Next 服务端缓存，两者独立
 *   layout     用哪套页头页脚：'main'（首页、列表、详情…）| 'checkout'（购物车、结算）
 *              对应 app/pc|m/(main)/、app/pc|m/(checkout)/ 目录
 *   query      （可选）页面会用到的查询参数白名单，例如分页 ['page', 'sort']。不写 = 不用任何参数：
 *              proxy 会去掉所有查询参数再交给页面（utm_*、gclid 等追踪参数不会让页面变动态、不会拆分缓存）；
 *              CDN 缓存键也只放白名单参数。见 lib/router/query.ts、docs/next_cache.md 第 15 节
 *   platforms  哪些端有这个页面（app/pc、app/m 下有没有这个页面文件，check:routes 校验）；不在列表里的端访问一律返回本端 404
 *
 * 规则：
 *   1. 按书写顺序匹配，先到先得 —— 越具体的规则越靠前
 *   2. 路由表里没有的 URL 一律 404；内部页面路径（如 /goods/123）对外不可访问
 *   3. 代码里的链接一律用 href.xxx() 生成
 *
 * 校验文件与路由表是否一致：pnpm check:routes
 */

export type RouteDef = {
  cdn: CdnTtl // 必填：每个路由都要明确 CDN 缓存多久
  layout: 'main' | 'checkout' // 必填：页头页脚
  query?: readonly string[] // 可选：页面用到的查询参数白名单
  pattern: string
  page?: string
  platforms: readonly Platform[]
}

export const routes = {
  //            CDN      布局
  home: { cdn: '5m', layout: 'main', pattern: '/', platforms: ['pc', 'm'] },
  login: { cdn: '30m', layout: 'main', pattern: '/login', platforms: ['pc', 'm'] },
  register: { cdn: '30m', layout: 'main', pattern: '/register', platforms: ['pc', 'm'] },
  categories: { cdn: '30m', layout: 'main', pattern: '/category', platforms: ['pc', 'm'] },
  account: { cdn: '30m', layout: 'main', pattern: '/account', platforms: ['pc', 'm'] }, // 个人中心：页面骨架所有人相同可以缓存，用户数据走 CSR

  // /s/ice
  // ---- 从线上 vevor.com 探测到的路由（2026-12）：先占位，页面内容后续开发 ----
  reviews: { cdn: '5m', layout: 'main', pattern: '/reviews/:slug-p_:id(\\d+).html', page: '/reviews/[id]', query: ['rate', 'onlySku', 'source', 'type', 'sort', 'page'], platforms: ['pc', 'm'] },
  goodsFaq: { cdn: '5m', layout: 'main', pattern: '/goods/faq/inquiry', page: '/qa', query: ['goodSn', 'page'], platforms: ['pc', 'm'] },
  promotion: { cdn: '5m', layout: 'main', pattern: '/promotion/:slug-special-:id(\\d+).html', page: '/promotion/[id]', platforms: ['pc', 'm'] },
  staticPageManual: { cdn: '30m', layout: 'main', pattern: '/pages/contact-us/:code', page: '/static-page/contact-us/[code]', platforms: ['pc', 'm'] },
  staticPage: { cdn: '30m', layout: 'main', pattern: '/pages/:slug', page: '/static-page/[slug]', platforms: ['pc', 'm'] },
  dailyDeals: { cdn: '5m', layout: 'main', pattern: '/daily-deals', platforms: ['pc', 'm'] },
  dailyDealsCategory: { cdn: '5m', layout: 'main', pattern: '/daily-deals/:slug-c_:id(\\d+)', page: '/daily-deals/[id]', platforms: ['pc', 'm'] },
  bestSellers: { cdn: '5m', layout: 'main', pattern: '/best-sellers', platforms: ['pc', 'm'] },
  bestSellersCategory: { cdn: '5m', layout: 'main', pattern: '/best-sellers/:slug-c_:id(\\d+)', page: '/best-sellers/[id]', platforms: ['pc', 'm'] },
  newArrivals: { cdn: '5m', layout: 'main', pattern: '/new', platforms: ['pc', 'm'] },
  newArrivalsCategory: { cdn: '5m', layout: 'main', pattern: '/new/:slug-c_:id(\\d+)', page: '/new/[id]', platforms: ['pc', 'm'] },
  clearance: { cdn: '5m', layout: 'main', pattern: '/clearance', platforms: ['pc', 'm'] },
  videos: { cdn: '30m', layout: 'main', pattern: '/videos', platforms: ['pc', 'm'] },
  diyIdeas: { cdn: '30m', layout: 'main', pattern: '/diy-ideas', platforms: ['pc', 'm'] },
  memberClub: { cdn: '30m', layout: 'main', pattern: '/vevor-plus/describe', platforms: ['pc', 'm'] },
  userIndex: { cdn: 'none', layout: 'main', pattern: '/user/index', platforms: ['pc', 'm'] },
  userOrders: { cdn: 'none', layout: 'main', pattern: '/user/myorder', query: ['index'], platforms: ['pc', 'm'] },

  // /s/small-electric-space-heater（SEO 落地页，可收录）
  search: { cdn: '5m', layout: 'main', pattern: '/s/:keyword', page: '/search/[keyword]', platforms: ['pc', 'm'] },
  // /diesel-heater-c_10321
  category: { cdn: '5m', layout: 'main', pattern: '/:slug-c_:id(\\d+)', page: '/category/[id]', platforms: ['pc', 'm'] },
  // /diesel-heater-c_10321/vevor-diesel-air-heater-...-p_010918716540
  goods: { cdn: '5m', layout: 'main', pattern: '/:catSlug-c_:catId(\\d+)/:slug-p_:id(\\d+)', page: '/goods/[catId]/[id]', platforms: ['pc', 'm'] },

  compare: { cdn: '30m', layout: 'main', pattern: '/compare', platforms: ['pc'] }, // 只有 PC：手机访问 → M 端 404
  me: { cdn: 'none', layout: 'main', pattern: '/me', platforms: ['m'] },  // 只有 M：服务端读登录态，不能缓存

  ui: { cdn: 'none', layout: 'main', pattern: '/ui', platforms: ['pc', 'm'] }, // 组件演示，上线前删除

  // 交易：另一套页头页脚
  cart: { cdn: 'none', layout: 'checkout', pattern: '/cart', platforms: ['pc', 'm'] },
  checkout: { cdn: 'none', layout: 'checkout', pattern: '/checkout', platforms: ['pc', 'm'] },
} as const satisfies Record<string, RouteDef>

export type RouteName = keyof typeof routes

/** 生成链接：<Link href={href.goods(goods)}> */
export const href = {
  home: () => '/',
  login: () => '/login',
  register: () => '/register',
  categories: () => '/category',
  account: () => '/account',
  search: (keyword: string) => `/s/${keywordToSlug(keyword)}`, // 连字符 slug，与线上一致
  category: (c: { id: string; slug: string }) => buildPath(routes.category.pattern, c),
  goods: (g: { id: string; slug: string; category: { id: string; slug: string } }) =>
    buildPath(routes.goods.pattern, {
      catSlug: g.category.slug,
      catId: g.category.id,
      slug: g.slug,
      id: g.id,
    }),
  compare: () => '/compare',
  me: () => '/me',
  reviews: (g: { id: string; slug: string }) => `/reviews/${g.slug}-p_${g.id}.html`,
  goodsFaq: (goodSn: string) => `/goods/faq/inquiry?goodSn=${encodeURIComponent(goodSn)}`,
  promotion: (p: { id: string; slug: string }) => `/promotion/${p.slug}-special-${p.id}.html`,
  staticPageManual: (code: string) => `/pages/contact-us/${encodeURIComponent(code)}`,
  staticPage: (slug: string) => `/pages/${slug}`,
  dailyDeals: () => '/daily-deals',
  dailyDealsCategory: (c: { id: string; slug: string }) => `/daily-deals/${c.slug}-c_${c.id}`,
  bestSellers: () => '/best-sellers',
  bestSellersCategory: (c: { id: string; slug: string }) => `/best-sellers/${c.slug}-c_${c.id}`,
  newArrivals: () => '/new',
  newArrivalsCategory: (c: { id: string; slug: string }) => `/new/${c.slug}-c_${c.id}`,
  clearance: () => '/clearance',
  videos: () => '/videos',
  diyIdeas: () => '/diy-ideas',
  memberClub: () => '/vevor-plus/describe',
  userIndex: () => '/user/index',
  userOrders: (index = 0) => `/user/myorder?index=${index}`,
  ui: () => '/ui',
  cart: () => '/cart',
  checkout: () => '/checkout',
} satisfies Record<RouteName, (...args: never[]) => string>
