# vevor-web

用一个 Next.js 16 项目同时渲染 vevor.com 的 PC 端和 M 端。两端 URL 完全相同，服务端判断该给用户看 PC 版还是 M 版。数据接口由 Java 提供，这个项目只做 Web 层。

第一次接触这个项目，先看 `docs/architecture.md` 的全景图，再按顺序读：**第 3 节（代码跑在哪）→ 第 4 节（一个请求怎么走）→ 第 5 节（loaders）→ 第 7 节（每个文件干什么）**。

---

## 1. 快速开始

```bash
nvm use            # Node 22（.nvmrc）
pnpm install
pnpm dev           # PC → http://localhost:3001    M → http://localhost:3002
```

没配置 `JAVA_API_BASE_URL` 时，开发环境自动使用 `src/mocks/` 里的假数据，不需要 Java 也能跑起来。

> 移动、重命名过页面目录后，先 `rm -rf .next .next-pc .next-m` 再启动，避免旧的构建缓存报错。

## 2. 常用命令

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 同时启动 PC（3001）和 M（3002）两个开发进程，对应线上 app_pc、app_m |
| `pnpm dev:pc` / `pnpm dev:m` | 只启动 PC / 只启动 M |
| `pnpm dev:all` | 一个进程两端都服务，按 UA 判断（3000），用来验证 PC / M 分流 |
| `pnpm build` | 生产构建（本地没有 Java 时：`USE_MOCK=true pnpm build`） |
| `pnpm build:test` / `build:pre` / `build:prod` | 按环境构建（读 `env/<env>.env`，`docs/env.md`） |
| `pnpm start:pc` / `pnpm start:m` | 生产构建后分别启动 PC / M |
| `pnpm check` | 提交前检查：lint + 类型 + 路由表 + 端识别 + 单元测试 |
| `pnpm test` | 单元测试（`tests/`） |
| `pnpm icon <iconfont 链接>` | 更新图标 |
| `pnpm upload:static` | 静态资源上传 S3（`S3_BUCKET=...`），发布时用 |
| `pnpm smoke` | 发布后冒烟测试（`BASE=https://...`） |

---

## 3. 代码到底跑在哪？Node 还是浏览器？

**`src/app` 里的代码默认都运行在 Node（服务端），但不是全部。** 线上每个 pod 里跑的是一个 Node 进程（`node server.js`，由 `pnpm build` 生成），它负责接收请求、执行 proxy、渲染页面、处理接口。浏览器拿到的是渲染好的 HTML，外加少量需要交互的组件的 JS。

```
┌─────────────────────────── 一个 pod：Node 进程（node server.js） ───────────────────────────┐
│                                                                                           │
│  src/proxy.ts                每个页面请求最先到这里：判断 PC / M、匹配路由表、内部转发            │
│        │                                                                                  │
│        ▼                                                                                  │
│  src/app/pc/**  或  src/app/m/**                                                           │
│     layout.tsx、page.tsx     Server Component：在 Node 里执行，可以直接 await 请求 Java         │
│        │  调用                                                                             │
│        ▼                                                                                  │
│  src/loaders → src/services → src/lib/request（http）──────────────────▶  Java API          │
│                                                                                           │
│  src/app/api/**/route.ts     接口（BFF）：在 Node 里执行，浏览器用 AJAX 调它                     │
│                                                                                           │
│  输出：完整的 HTML  +  'use client' 组件的 JS                                                 │
└───────────────────────────────────────────┬───────────────────────────────────────────────┘
                                            │
                                            ▼
┌────────────────────────────────────── 用户的浏览器 ──────────────────────────────────────────┐
│  先显示服务端给的 HTML（首屏就是完整内容，PC 就是 PC、M 就是 M，不会闪）                            │
│  再执行 'use client' 组件的 JS（hydrate）：搜索框可以输入、按钮可以点、Modal 可以打开               │
│  这些组件需要数据时：src/hooks → src/apis → clientHttp → fetch('/api/bff/...') → 回到 Node     │
└───────────────────────────────────────────────────────────────────────────────────────────┘
```

| 代码 | 在哪运行 | 怎么认出来 |
| --- | --- | --- |
| `src/instrumentation.ts` | Next 服务端钩子：启动日志；页面 / 接口未捕获异常统一记日志（`onRequestError`） |
| `src/proxy.ts` | 只在 Node（Next 16 的 proxy 固定运行在 Node.js 运行时） | 文件名 |
| `src/app/**/page.tsx`、`layout.tsx` | 只在 Node | 没有 `'use client'` 的组件默认是 Server Component |
| `src/app/api/**/route.ts`、`robots.ts`、`sitemap.ts` | 只在 Node | 文件名 |
| `src/loaders`、`src/services`、`src/lib/request/index.ts`、`auth.ts`、`src/lib/bff.ts` | 只在 Node | 文件开头有 `import 'server-only'`，被浏览器代码引用会直接构建失败 |
| 写了 `'use client'` 的组件（`SearchBox`、`form/*`、`Modal`、`pc/pages/account` …） | Node 先渲染一次 HTML，浏览器再执行一次（hydrate），之后的交互只在浏览器 | 文件第一行 `'use client'` |
| `src/apis`、`src/hooks`、`src/lib/request/client.ts`、`src/lib/navigate.ts` | 只在浏览器（被 `'use client'` 组件调用） | — |
| `src/utils`、`src/config/routes.ts`、`src/types` | 哪里引用就在哪里运行（纯函数、纯数据） | — |

**为什么要分清楚**：

- 只在 Node 运行的代码可以访问 Java 内网地址、读 httpOnly cookie、使用密钥，这些都不会出现在浏览器里。
- 浏览器代码会被下载到用户手机上，越少越好。纯展示的部分保持 Server Component（不发 JS），只有需要交互的部分写 `'use client'`。
- Server Component 里不能用 `useState`、`onClick`；`'use client'` 组件里不能直接请求 Java（要走 `/api/bff`）。

---

## 4. 一个请求怎么走：怎么区分并"转发"到 PC / M

以手机打开商品详情为例：`GET /diesel-heater-c_10321/vevor-diesel-air-heater-...-p_010918716540`

```
① CloudFront（CDN）
   CloudFront Function 根据 User-Agent 写入请求头
   x-header-platform: m        （平板归 PC，默认 pc）
   CDN 上有缓存（缓存键 = 域名 + x-header-platform + URL）→ 直接返回，后面都不走
        │
② ALB（负载均衡）
   x-header-platform = m → 发给 app_m 那组 pod；其他 → app_pc 那组 pod      （docs/split.md）
        │
③ src/proxy.ts（pod 里的 Node 进程，每个页面请求最先执行）
   a. detectPlatform()            → 'm'
        优先级：APP_PLATFORM 环境变量（app_m 的 pod 固定是 m）
              > x-header-platform 请求头 > CloudFront 设备头 > User-Agent
   b. matchRoute(pathname)        → 路由表 src/config/routes.ts 里的 goods
        pattern '/:catSlug-c_:catId(\d+)/:slug-p_:id(\d+)'，取出 catId=10321、id=010918716540
   c. 路由表 platforms 里有 m 吗？ → 有（没有就转到 404 页）
   d. 内部 rewrite 到 /m/goods/10321/010918716540
   e. 按路由表 cdn: '5m' 加响应头 Cache-Control: s-maxage=300
        │
④ Next.js 按内部路径找文件（同一个 Node 进程内，不是再发一次 HTTP 请求）
   /m/goods/10321/010918716540
     → src/app/m/layout.tsx                         M 根布局：<html class="m">、m.scss、GTM/vcr 脚本
     → src/app/m/(main)/layout.tsx                  M 主站页头页脚（括号目录不出现在路径里）
     → src/app/m/(main)/goods/[catId]/[id]/page.tsx params = { catId: '10321', id: '010918716540' }
        │
⑤ page.tsx
   loadGoodsPage(params)   ← src/loaders/goods.ts：取数；商品不存在 404；分类不对 301
   goodsMetadata(params)   ← src/loaders/goods.ts：title、canonical
   <Goods goods={…} />     ← src/m/pages/goods：M 的商品详情视图
        │
⑥ 输出 HTML 给浏览器（ISR：同时缓存 300 秒）
```

**关键点**：

- "转发"其实是 **rewrite（改写内部路径）**：浏览器地址栏一直是原来的 URL，`/pc`、`/m` 只在服务端内部存在，用户和搜索引擎看不到。直接访问 `/m/goods/...` 会因为路由表匹配不上而返回 404。
- PC / M 用的是**同一份代码、同一个镜像**。线上拆成两组 pod（`APP_PLATFORM=pc`、`APP_PLATFORM=m`）只是为了流量和资源隔离；本地 `pnpm dev:all` 一个进程也能同时服务两端。
- 同一个 URL 用电脑打开，只有 ③a 的结果不同（`pc`），于是走 `src/app/pc/**` 和 `src/pc/pages/goods`；取数和 SEO（loaders）是同一份。

---

## 5. `src/loaders` 是干什么的？

**loaders 是"一个页面需要的数据和 SEO 信息"，PC 和 M 共用。**

PC 和 M 各有一个商品详情页文件（`app/pc/.../page.tsx`、`app/m/.../page.tsx`）。如果取数、404 判断、title、canonical 各写一份，时间长了两边一定会改得不一样（例如 PC 的 title 改了 M 没改，SEO 就不一致）。所以把这些逻辑放到 `src/loaders/goods.ts`，两个页面文件都只调用它：

```
src/app/pc/(main)/goods/[catId]/[id]/page.tsx ─┐                          ┌─▶ src/pc/pages/goods（PC 长什么样）
                                              ├─▶ src/loaders/goods.ts ──┤
src/app/m/(main)/goods/[catId]/[id]/page.tsx ──┘    取数、404、301、SEO     └─▶ src/m/pages/goods（M 长什么样）
                                                           │
                                                           ▼
                                                 src/services/goods.ts（调 Java）
```

页面文件因此非常薄：

```tsx
// src/app/m/(main)/goods/[catId]/[id]/page.tsx
export const revalidate = 300                                      // 渲染配置（Next 规定必须写在页面文件里）
export async function generateMetadata({ params }) {
  return goodsMetadata(await params)                               // SEO：loaders
}
export default async function Page({ params }) {
  const p = await params
  const { goods } = await loadGoodsPage(p)                         // 数据：loaders
  return <Goods goods={goods} catId={p.catId} id={p.id} />         // 视图：m/pages
}
```

| 放进 loaders | 不放进 loaders |
| --- | --- |
| 页面需要的数据（可以组合多个 services，`Promise.all` 并行） | 调 Java 的具体请求（放 `services`，loaders 调 services） |
| `generateMetadata` 的内容：title、description、canonical、robots | 页面长什么样（放 `pc/pages`、`m/pages`） |
| 页面级的判断：不存在 → `notFound()`；URL 不规范 → `permanentRedirect()` | `revalidate` / `dynamic`（Next 要求写在页面文件里，`pnpm check:routes` 检查两端一致） |
| 静态页面的 metadata（`loaders/static.ts`） | 只有一端有的页面（直接写在那一端的页面文件里，如 `/compare`、`/me`） |

loaders 只在服务端运行（`import 'server-only'`），里面用 React 的 `cache()` 保证 `generateMetadata` 和页面本身只请求一次 Java。

### services、loaders、apis、hooks 的区别

| 目录 | 一句话 | 在哪运行 | 谁调用它 |
| --- | --- | --- | --- |
| `services/` | 调 Java 的函数，一个接口一个函数 | Node | loaders、BFF 接口（`app/api/bff`） |
| `loaders/` | 一个页面要的数据 + SEO，两端共用 | Node | `app/pc/**/page.tsx`、`app/m/**/page.tsx` |
| `apis/` | 浏览器调本站 `/api/bff/*` 的函数 | 浏览器 | hooks、`'use client'` 组件 |
| `hooks/` | 浏览器端的数据 hooks（SWR：缓存、去重、自动刷新） | 浏览器 | `'use client'` 组件（如个人中心） |

两条取数路线：

```
服务端渲染（SEO、可缓存：首页、商品、分类）           浏览器取数（因人而异、实时：个人中心、库存、联想词）
page.tsx → loaders → services → http → Java         组件 → hooks → apis → clientHttp → /api/bff/* → services → authHttp → Java
```

---

## 6. 页面与渲染方式

每个页面文件顶部的注释写了渲染方式和原因。

| URL | 页面文件（pc、m 各一份） | 渲染 | CDN | 说明 |
| --- | --- | --- | --- | --- |
| `/` | `app/{pc,m}/(main)/page.tsx` | ISR 300s | 5m | 首页 |
| `/category` | `(main)/category/page.tsx` | ISR 3600s | 30m | 分类树 |
| `/diesel-heater-c_10321` | `(main)/category/[id]/page.tsx` | ISR 600s | 5m | 首次访问生成并缓存 |
| `/diesel-heater-c_10321/xxx-p_010918716540` | `(main)/goods/[catId]/[id]/page.tsx` | ISR 300s + 库存 CSR | 5m | 页面秒开，库存在浏览器实时请求 |
| `/s/ice` | `(main)/search/[keyword]/page.tsx` | SSR | 5m | 关键词无限，每次实时渲染 |
| `/login`、`/register` | `(main)/login`、`register` | SSG | 30m | 与用户无关，构建时生成 |
| `/account` | `(main)/account` | SSG + CSR | 30m | 骨架所有人相同，用户数据浏览器里请求 |
| `/cart`、`/checkout` | `(checkout)/cart`、`checkout` | SSG + CSR | 不缓存 | 交易页头页脚 |
| `/compare`（仅 PC） | `app/pc/(main)/compare` | ISR 600s | 30m | 手机访问 → M 端 404 |
| `/me`（仅 M） | `app/m/(main)/me` | SSR | 不缓存 | 读登录 cookie；电脑访问 → PC 端 404 |
| `/ui` | `(main)/ui` | SSG | 不缓存 | 组件演示，上线前删除 |

| 渲染方式 | 写法 | 含义 |
| --- | --- | --- |
| SSG | `export const dynamic = 'force-static'` | 构建时生成 HTML，之后一直用 |
| ISR | `export const revalidate = 300` | 生成后缓存 300 秒，过期后后台重新生成；`/api/revalidate` 可立即刷新 |
| SSR | `export const dynamic = 'force-dynamic'` | 每次请求都实时渲染 |
| CSR | `'use client'` 组件 + `hooks` / `apis` | 浏览器里请求 `/api/bff/*` |

注意：页面里只要读了 `cookies()` / `headers()`（包括用了 `authHttp`），就会变成 SSR，ISR 页面不要这样做。

---

## 7. 每个文件是干什么的

### 7.1 根目录

| 文件 | 作用 |
| --- | --- |
| `package.json` | 依赖和命令（第 2 节） |
| `pnpm-lock.yaml` | 依赖锁定 |
| `pnpm-workspace.yaml` | pnpm 配置：`allowBuilds` 声明哪些依赖允许执行安装脚本 |
| `cache-handler.mjs`、`cache-handler/core.mjs` | Next 缓存处理器：页面缓存和接口数据缓存存到 Redis（`REDIS_CACHE=on`）或每个 pod 内存（`docs/cache.md`） |
| `next.config.ts` | Next 配置：`output: 'standalone'`（打镜像）、buildId / deploymentId（多 pod 版本一致）、`distDir`（开发时 PC/M 分开目录）、安全响应头、图片设置 |
| `tsconfig.json` | TypeScript 配置；`@/` 指向 `src/` |
| `eslint.config.mjs` | 代码检查；目录边界规则（pc / m 不能互相引用）；多页站规则（禁止 next/link、useRouter） |
| `postcss.config.mjs` | 只把 `src/m/` 下样式的 px 转成 rem |
| `icons.config.mjs` | iconfont 项目 id 与 PC / M 的对应关系 |
| `.env.example` | 环境变量示例：`JAVA_API_BASE_URL`、`NEXT_PUBLIC_GTM_ID`、`APP_PLATFORM` |
| `.nvmrc` | Node 版本 |
| `Dockerfile` | 生产镜像：安装依赖 → `pnpm build` → 只拷贝 standalone 产物 |
| `.dockerignore`、`.gitignore` | 忽略文件 |
| `next-env.d.ts`、`tsconfig.tsbuildinfo` | Next / TypeScript 自动生成，不用改 |
| `AGENTS.md`、`cdn.png`、`directory-structure.png` | 团队添加的说明文件 |

### 7.2 `src/proxy.ts`

所有页面请求的入口（第 4 节 ③）：判断 PC / M → 匹配路由表 → 内部 rewrite 到 `/pc/...` 或 `/m/...` → 按路由表写 CDN 缓存头。还会加调试响应头 `x-platform`（最终渲染的端）、`x-route`（匹配到的路由名）。不处理 `/api/*`、`/_next/*` 和带扩展名的静态文件。

### 7.3 `src/app/`：路由（Next.js 约定的目录）

```
src/app/
├── pc/                                  PC 版（地址栏看不到 /pc）
│   ├── layout.tsx                       PC 根布局：<html class="pc">、引入 globals.scss + pc.scss、第三方脚本
│   ├── not-found.tsx                    兜底 404（根布局里出错时用）
│   ├── (main)/                          主站布局组（括号不出现在 URL 里）
│   │   ├── layout.tsx                   → src/pc/layouts/MainLayout（Header + Footer）
│   │   ├── error.tsx                    页面渲染出错时显示（保留页头页脚）
│   │   ├── not-found.tsx                404 页（带页头页脚）
│   │   ├── [...notFound]/page.tsx       路由表匹配不上的 URL 由 proxy 转到这里，统一 404
│   │   ├── page.tsx                     首页
│   │   ├── category/page.tsx            全部分类
│   │   ├── category/[id]/page.tsx       分类商品列表
│   │   ├── goods/[catId]/[id]/page.tsx  商品详情
│   │   ├── search/[keyword]/page.tsx    搜索
│   │   ├── login/、register/            登录、注册
│   │   ├── account/                     个人中心
│   │   ├── compare/                     商品对比（只有 PC）
│   │   └── ui/                          组件演示
│   └── (checkout)/                      交易布局组
│       ├── layout.tsx                   → src/pc/layouts/CheckoutLayout（无搜索、无导航）
│       ├── error.tsx
│       ├── cart/、checkout/             购物车、结算
├── m/                                   M 版，结构同上；没有 compare，多一个 me/（只有 M）
├── api/                                 本站接口（运行在 Node，两端共用）
│   ├── bff/auth/login、logout           登录（写 httpOnly cookie）、退出
│   ├── bff/user/profile、orders、addresses、coupons   个人中心数据
│   ├── bff/goods/stock                  实时库存
│   ├── bff/search/suggest               搜索联想
│   ├── revalidate/                      Java 数据变更后调用，刷新 Next 缓存
│   └── health/                          k8s 健康检查
├── robots.ts                            /robots.txt
├── sitemap.ts                           /sitemap.xml
└── global-error.tsx                     连根布局都出错时的兜底页
```

**页面文件（page.tsx）只做四件事**：渲染配置（`revalidate` / `dynamic`）、调用 loaders 取数、`generateMetadata`、选择 `pc/pages` 或 `m/pages` 里的视图。不写 JSX 细节。

### 7.4 `src/pc/`、`src/m/`：两端各自的视图（结构对称）

| 目录 | 作用 |
| --- | --- |
| `pages/<页面>/index.tsx` | 页面视图：这一端的页面长什么样。数据由 `app/` 的 page.tsx 通过 props 传进来，自己不请求接口（个人中心这类 CSR 页面除外，它用 hooks） |
| `layouts/MainLayout.tsx` | 主站布局：Header + 内容 + Footer（M 还有 TabBar） |
| `layouts/CheckoutLayout.tsx` | 交易布局：CheckoutHeader + 内容 + CheckoutFooter |
| `components/Header`、`Footer` | 主站页头、页脚 |
| `components/CheckoutHeader`、`CheckoutFooter` | 交易页头、页脚 |
| `components/GoodsCard` | 商品卡片（两端样式不同所以各一份） |
| `components/Icon` | 图标组件，`name` 有类型提示 |
| `components/TabBar`（仅 M） | 底部导航 |
| `icons/` | `pnpm icon` 生成：`iconfont.css`、字体文件、`names.ts`（图标名类型） |
| `styles/pc.scss` / `m.scss` | 这一端的全部样式；引入公共组件样式；定义尺寸变量（`--vv-control-h` 等） |

规则：`pc/` 和 `m/` 不能互相引用（ESLint 检查）；两端都要用的东西放到公共目录。

### 7.5 `src/config/`

| 文件 | 作用 |
| --- | --- |
| `routes.ts` | **统一路由表**：每个页面的 CDN 缓存时间、布局、对外 URL 规则、内部页面路径、哪些端有；`href.xxx()` 生成链接（第 8 节） |
| `env.ts` | 环境变量：Java 地址、是否用 mock、cookie 名、revalidate 密钥、站点地址 |

### 7.6 `src/loaders/`（第 5 节）

| 文件 | 作用 |
| --- | --- |
| `site.ts` | 站点级 metadata（title 模板），两个根布局共用 |
| `static.ts` | 静态页面的 metadata：登录、注册、个人中心、购物车、结算、ui |
| `home.ts` | 首页数据 |
| `categories.ts` | 全部分类：数据 + metadata |
| `category.ts` | 分类列表：数据 + metadata；分类不存在 404 |
| `goods.ts` | 商品详情：数据 + metadata；不存在 404；分类不对 301 |
| `search.ts` | 搜索：数据 + metadata |

### 7.7 `src/services/`：服务端调 Java

| 文件 | 作用 |
| --- | --- |
| `goods.ts` | 商品、商品列表、分类下商品、库存 |
| `category.ts` | 分类树、单个分类 |
| `search.ts` | 搜索结果、联想词 |
| `user.ts` | 个人资料、订单、地址、优惠券（带登录态，用 `authHttp`） |
| `auth.ts` | 登录 |

每个函数里：没配 Java 地址时返回 `mocks/` 的假数据；配了就用 `http` / `authHttp` 请求 Java，并带上缓存标签（`next.tags`，用于 `/api/revalidate` 刷新）。接口路径以 Java 评审结果为准（文件里有 TODO）。

### 7.8 `src/apis/`、`src/hooks/`：浏览器取数

| 文件 | 作用 |
| --- | --- |
| `apis/user.ts`、`auth.ts`、`goods.ts`、`search.ts` | 浏览器调 `/api/bff/*` 的函数，PC / M 共用 |
| `hooks/useAccount.ts` | 个人中心数据：useProfile、useOrders、useAddresses、useCoupons |
| `hooks/useStock.ts` | 实时库存，30 秒自动刷新 |

### 7.9 `src/lib/`：基础设施

| 文件 | 作用 |
| --- | --- |
| `platform.ts` | 判断 PC / M：`detectPlatform()`、`appPlatform()`（读 APP_PLATFORM）、UA 正则 |
| `edge.ts` | 读取 CDN 写入的请求头（`x-header-platform`、`x-header-bot` 等），新增 CDN 头在这里登记 |
| `navigate.ts` | JS 里跳转页面（整页加载），代替 `router.push` |
| `bff.ts` | BFF 接口的统一返回格式 `{ code, message, data }`、错误处理、访问日志、requestId |
| `logger.ts` | 结构化 JSON 日志（`docs/logging.md`） |
| `router/pattern.ts` | 解析路由规则（`:id(\d+)` 这类写法）、按规则生成 URL |
| `router/match.ts` | 用路由表匹配 URL、转换成内部路径 |
| `router/query.ts` | 查询参数白名单：proxy 只把路由表 `query` 里的参数交给页面，去掉 utm_* 等追踪参数 |
| `router/cdn.ts` | 路由表的 `cdn: '5m'` → `Cache-Control` 响应头 |
| `request/core.ts` | 请求库核心：基于 fetch，axios 风格的拦截器、超时、取消重复请求 |
| `request/interceptors.ts` | 公共拦截器：解包 Java 响应、业务错误转异常、日志 |
| `request/index.ts` | `http`：服务端请求 Java（不带用户身份，可缓存） |
| `request/auth.ts` | `authHttp`：服务端请求 Java（自动带登录 token，不缓存） |
| `request/client.ts` | `clientHttp`：浏览器请求 `/api/bff`（401 自动跳登录） |

### 7.10 `src/components/`：两端共用组件

| 文件 | 作用 |
| --- | --- |
| `form/` | 表单组件：Form、Form.Item、Button、Input、Radio、Checkbox，带校验和无障碍（`docs/components.md`） |
| `Modal/` | 对话框 |
| `Drawer/` | 抽屉（左右上下） |
| `overlay/` | Modal / Drawer 共用：动画、焦点管理、Esc、滚动锁定、背景 inert |
| `Link.tsx` | 站内链接，输出普通 `<a>`（多页站） |
| `ThirdPartyScripts.tsx` | 每页加载一次的脚本：vcr.js、GTM |
| `SearchBox.tsx` | 搜索框 + 联想词 |
| `LoginForm.tsx`、`AddressForm.tsx`、`LogoutButton.tsx` | 登录表单、新增地址表单、退出按钮 |
| `StockStatus.tsx` | 实时库存显示（CSR 示例） |
| `Price.tsx` | 价格显示 |
| `ErrorView.tsx` | 出错页内容（`error.tsx` 使用） |
| `PlatformBadge.tsx` | 开发期标记当前是 PC 还是 M |
| `demo/UiDemo.tsx` | `/ui` 组件演示页内容 |

### 7.11 其他 `src/` 目录

| 目录 | 作用 |
| --- | --- |
| `mocks/` | 本地假数据（商品、分类、用户） |
| `types/` | 类型定义：商品、分类、库存、用户、订单、地址 |
| `utils/` | 纯函数，统一 `import { … } from '@/utils'`：`format`（金额、日期）、`string`、`url`、`validate`、`function`（防抖、节流） |
| `styles/` | `globals.scss`（reset）、`_variables.scss`（颜色等 CSS 变量）、`_mixins.scss`（Sass 工具）、`fonts.ts`（字体）、`fonts/`（字体文件） |

### 7.12 `scripts/`、`tests/`、`deploy/`、`docs/`

| 文件 | 作用 |
| --- | --- |
| `scripts/dev.mjs` | `pnpm dev`：同时启动 PC、M 两个开发进程 |
| `scripts/build.mjs` | `pnpm build:<env>`：读 `env/<env>.env` 后执行 next build |
| `scripts/check-routes.mjs` | 校验路由表与页面文件一致、两端渲染配置一致 |
| `scripts/check-platform.mjs` | 校验 CloudFront Function 和项目的 PC / M 判断一致 |
| `scripts/icon.mjs` | `pnpm icon`：下载 iconfont 并生成类型 |
| `scripts/upload-static.sh` | 静态资源上传 S3 |
| `scripts/smoke-test.sh` | 发布后冒烟测试 |
| `tests/*.test.mjs` | 单元测试：端识别、路由、CDN 缓存头、proxy、请求库、表单校验、工具函数 |
| `deploy/k8s/base/` | EKS 部署清单（公共）：PC、M 两组 Deployment / Service / HPA / PDB，一个 Ingress（ALB） |
| `deploy/k8s/overlays/test、pre、prod/` | 各环境差异：namespace、镜像 tag、pod 数、资源、证书；`configmap.env` 是运行时配置 |
| `env/test.env、pre.env、prod.env` | 各环境构建时配置（`pnpm build:<env>` 读取） |
| `deploy/logging/` | 日志采集：Fluent Bit 配置、ES 索引模板、保留策略（`docs/logging.md`） |
| `deploy/cloudfront/platform-function.js` | CloudFront Function 参考实现（写 `x-header-platform`、`x-header-bot`） |
| `docs/` | 详细文档（第 14 节） |

---

## 8. 统一路由表 `src/config/routes.ts`

所有页面在这里登记。每行依次是 CDN 缓存时间、布局、对外 URL 规则、内部页面、哪些端有：

```ts
//            CDN      布局
home:       { cdn: '5m',   layout: 'main',     pattern: '/',          platforms: ['pc', 'm'] },
search:     { cdn: '5m',   layout: 'main',     pattern: '/s/:keyword', page: '/search/[keyword]', platforms: ['pc', 'm'] },
goods:      { cdn: '5m',   layout: 'main',     pattern: '/:catSlug-c_:catId(\\d+)/:slug-p_:id(\\d+)', page: '/goods/[catId]/[id]', platforms: ['pc', 'm'] },
compare:    { cdn: '30m',  layout: 'main',     pattern: '/compare',   platforms: ['pc'] },
me:         { cdn: 'none', layout: 'main',     pattern: '/me',        platforms: ['m'] },
cart:       { cdn: 'none', layout: 'checkout', pattern: '/cart',      platforms: ['pc', 'm'] },
```

| 字段 | 说明 |
| --- | --- |
| `cdn` | CDN 缓存时间：`'30m'`、`'5m'`、`'1h'`、`'90s'`、`'none'`。proxy 输出 `Cache-Control: public, max-age=0, s-maxage=…`（`docs/cdn.md`） |
| `layout` | `main` / `checkout`，对应 `app/{pc,m}/(main)/`、`(checkout)/` |
| `pattern` | 对外 URL 规则：`:name` 是动态段（不跨 `/`），`:name(\d+)` 带正则约束，其余按原样匹配 |
| `page` | 内部页面路径（动态规则必填）；pattern 里的 `:xxx` 想在页面 params 里拿到，就在 page 里写 `[xxx]` |
| `platforms` | 哪些端有；不在列表里的端访问返回本端 404，并且那一端不能有页面文件 |

规则按书写顺序匹配，越具体的越靠前；路由表外的 URL 一律 404。代码里的链接一律用 `href.xxx()` 生成，例如 `href.goods(goods)` → `/diesel-heater-c_10321/vevor-...-p_010918716540`。

### 新增一个页面

1. `src/config/routes.ts` 登记（`cdn`、`layout`、`pattern`、`page`、`platforms`），在 `href` 里加生成函数。
2. 需要数据和 SEO：在 `src/loaders/` 加一个文件（调用 `src/services/`）。
3. 建页面文件：`src/app/pc/(<layout>)/<page>/page.tsx`，两端都有就再建 `src/app/m/...`，两边的 `revalidate` / `dynamic` 写成一样。
4. 建视图：`src/pc/pages/<name>/index.tsx` 和/或 `src/m/pages/<name>/index.tsx`。
5. `pnpm check`。

不要在 `src/` 下直接建 `pages/` 目录（Next.js 会当成旧的 Pages Router）；`src/pc/pages`、`src/m/pages` 不受影响。

---

## 9. 页头页脚、页面跳转

**两套页头页脚**：`main`（首页、列表、详情、搜索、登录、个人中心…）和 `checkout`（购物车、结算，没有搜索框和导航，M 没有 TabBar）。带括号的目录是 Next.js 的"路由组"，只用来给一组页面套同一个布局，不出现在 URL 里。

**多页站**：每次跳转都是整页加载，和 Laravel Blade 一样，GTM、vcr.js 每页执行一次。站内链接用 `@/components/Link`（普通 `<a>`），JS 跳转用 `navigate()`；`next/link`、`useRouter` 已被 ESLint 禁止。哪些 Next 功能因此不能用见 `docs/mpa.md`。

---

## 10. 接口（BFF）与请求库

### 10.1 浏览器怎么拿数据

以个人中心 `/account` 为例，PC 和 M 用同一套接口：

```
pc/pages/account   m/pages/account        视图（'use client'）
        └────────┬────────┘
hooks/useAccount.ts      useProfile / useOrders …（SWR）
apis/user.ts             userApi.getProfile() → clientHttp.get('/user/profile')
        ▼  浏览器请求 GET /api/bff/user/profile（自动带 httpOnly cookie）
app/api/bff/user/profile/route.ts      BFF 接口（Node）
services/user.ts         getProfile() → authHttp（cookie 里的 token → Authorization）→ Java
```

浏览器不直接调 Java：登录 token 在 httpOnly cookie 里，前端 JS 读不到（防止被盗）；同源请求没有跨域问题；BFF 还可以合并接口、裁剪字段。

| 接口 | 说明 |
| --- | --- |
| `POST /api/bff/auth/login` | `{ email, password }`，mock 下任意邮箱 + 6 位以上密码；成功后写 httpOnly cookie `vv_token` |
| `POST /api/bff/auth/logout` | 清除 cookie |
| `GET /api/bff/user/profile` | 个人资料 |
| `GET /api/bff/user/orders?page=&pageSize=` | 订单分页 |
| `GET/POST /api/bff/user/addresses` | 地址列表 / 新增地址 |
| `GET /api/bff/user/coupons` | 优惠券 |
| `GET /api/bff/goods/stock?id=` | 实时库存（不需要登录） |
| `GET /api/bff/search/suggest?q=` | 搜索联想（不需要登录） |
| `POST /api/revalidate` | Java 数据变更后刷新缓存（需要 `x-revalidate-secret`） |

在浏览器 DevTools → Network → Fetch/XHR 里可以看到这些请求。未登录访问 `/account`，接口返回 401，自动跳 `/login?redirect=/account`。

### 10.2 请求库 `src/lib/request`

基于原生 fetch 封装，用法和 axios 类似。不用 axios 是因为 Next.js 的 ISR、数据缓存、`revalidateTag` 都依赖 fetch。

```ts
http.interceptors.request.use((config) => { config.headers = { ...config.headers, 'X-Site': 'us' }; return config })
http.interceptors.response.use((res) => res, (err) => Promise.reject(err))
const goods = await http.get<Goods>(`/goods/${id}`, { next: { revalidate: 300, tags: [`goods:${id}`] } })
```

| 实例 | 在哪用 | 说明 |
| --- | --- | --- |
| `http`（`@/lib/request`） | 服务端 services | 不带用户身份，结果可被 ISR 缓存 |
| `authHttp`（`@/lib/request/auth`） | 服务端 services | 自动带登录 token；会让页面变 SSR |
| `clientHttp`（`@/lib/request/client`） | 浏览器 | 只调本站 `/api/bff/*`；401 自动跳登录 |

**取消重复请求**（只有 `clientHttp` 默认开启，只对 GET）：同一个请求还没返回又发了一次，自动取消上一次，用 `isCancel(e)` 判断后忽略。

```ts
clientHttp.get('/user/orders', { params })                          // 默认：重复时取消上一次
clientHttp.get('/user/orders', { params, cancelPrevious: false })   // 这次不取消
clientHttp.get('/search/suggest', { params: { q }, cancelKey: 'search-suggest' })  // 参数不同也算同一个
clientHttp.cancel()                                                  // 取消全部
```

响应拦截器默认按 `{ code: 0, message, data }` 解包，`code` 非 0 抛 `HttpError`。Java 实际格式确定后只改 `lib/request/interceptors.ts`。

---

## 11. 样式、组件、图标

**样式（Sass）**

- `src/pc/styles/pc.scss`：PC，写 px。`src/m/styles/m.scss`：M，按 375 设计稿写 px，自动转 rem（100px = 1rem）；不想转的写大写 `PX`。
- 两端样式都嵌套在 `.pc { }` / `.m { }` 下，各自的根布局只加载自己那一端的 CSS。
- `src/styles/_variables.scss`：颜色等 CSS 变量；`_mixins.scss`：`ellipsis`、`flex-center` 等。
- M 端不要写行内 `style={{ height: 100 }}`（不会转 rem）。

**公共组件**：表单（Form、Button、Input、Radio、Checkbox，带校验）、Modal、Drawer，都考虑了无障碍；尺寸由各端 CSS 变量决定（M 控件 ≥ 44px）。用法见 `docs/components.md`，演示页 `/ui`。

**字体**：Inter Tight 400 / 700，自托管（不请求 vevorstatic.com）。

- 文件：`src/styles/fonts/InterTight-400.87ecc18.woff2`、`InterTight-700.de93c85.woff2`（从老站拷贝，基本不会变，直接提交在仓库里）。
- 引入：`src/styles/fonts.ts` 用 `next/font/local`，生成的就是 `@font-face { font-family: 'Inter Tight'; font-weight: 400/700; font-display: swap; … }`，另外自动预加载首屏字体、生成尺寸校准的兜底字体（加载前后页面不跳）、文件输出到 `/_next/static/media/`（带 hash，随静态资源上传 S3）。
- 使用：两个根布局的 `<html>` 上挂了字体变量，全站 `body { font-family: var(--font-family) }` 已经是 Inter Tight，不需要再写。
- 老站 iconfont（`iconfont.42aabee.woff2`，变量 `--font-vevor-icon`）：只有字体文件，图标类名在老站 CSS 里；新代码请用下面的 `pnpm icon`。

**图标**：PC、M 各一个 iconfont 项目。

```bash
pnpm icon //at.alicdn.com/t/c/font_3399028_cmry8tmq3to.css   # VEVOR-PC → src/pc/icons
pnpm icon //at.alicdn.com/t/c/font_2751292_ucdut8l9g5e.css   # VEVOR-M  → src/m/icons
```

```tsx
import Icon from '@/pc/components/Icon'
<Icon name="icon-month_warranty_36" className="xxx" />
```

---

## 12. 目录规则（`pnpm lint` 自动检查）

1. `src/pc`、`src/app/pc` 不能引用 `src/m`；`src/m`、`src/app/m` 不能引用 `src/pc`。
2. 公共目录（config、loaders、lib、apis、services、mocks、components、utils、types、hooks）不能引用 `pc` / `m`。
3. 两端都要用的东西放公共目录，不要复制一份。
4. 不用 `next/link`、`next/form`、`useRouter`（多页站）。
5. 只在服务端运行的文件加 `import 'server-only'`。

---

## 13. 本地验证 PC / M 分流

`pnpm dev` 的 3001 / 3002 固定只渲染一端。验证"按 UA 判断"用 `pnpm dev:all`（3000）：

```bash
curl -sI http://localhost:3000/login | grep -i x-platform                         # pc
curl -sI -A "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148" http://localhost:3000/login | grep -i x-platform   # m
curl -sI -A "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Mobile/15E148" http://localhost:3000/login | grep -i x-platform           # pc（平板归 PC）
curl -sI -H "x-header-platform: m" http://localhost:3000/login | grep -i x-platform    # m（模拟线上 CDN 写的头）
```

浏览器里用 DevTools 设备模拟切换 UA 后要刷新。项目只按设备判断，不提供"切换电脑版 / 手机版"。

---

## 14. 文档

| 文档 | 内容 |
| --- | --- |
| `docs/architecture.md` | **总体架构图**：全景、请求路径、BFF、代码分层、缓存、日志、发布、环境（先看这个） |
| `docs/FLOW.md` | 请求流转图、渲染方式时间线、新增页面步骤 |
| `docs/components.md` | 表单、Modal、Drawer 的用法和无障碍说明 |
| `docs/mpa.md` | 多页站：为什么不用 next/link、哪些 Next 功能不能用 |
| `docs/split.md` | PC / M 拆分部署（app_pc、app_m） |
| `docs/cdn.md` | CDN（CloudFront）配置手册：每个路由缓存时间、刷新、验证 |
| `docs/alb.md` | ALB 是什么、CDN 请求头方案 |
| `docs/pod.md` | 多 pod 部署（AWS EKS）与名词解释 |
| `docs/next_cache.md` | **Next.js 自身缓存详解**：五种缓存、`'use cache'`、刷新 API、缓存处理器、key 规则（含查询参数） |
| `docs/gap.md` | 首页 / 商品详情功能盘点：已具备、待补全、未考虑 |
| `docs/cache.md` | **缓存完整说明**：各层缓存、Next 缓存种类与取舍、多 pod 与 Redis、开关、刷新、排查、设计决策 |
| `docs/env.md` | **test / pre / prod 三套环境**：配置放哪、构建、部署、发布流程 |
| `docs/logging.md` | **日志方案**：JSON 日志 → Fluent Bit → ES（与 Java 同一套 Kibana），requestId 串联 |
| `docs/capacity.md` | **容量评估**：日 50 万 / 高峰 100 万 PV 的估算、瓶颈、压测方法 |
| `docs/build.md` | 构建与上线完整流程 |
| `docs/todo.md` | 上线前待办与风险清单 |
| `docs/chat.md` | 讨论记录 |
