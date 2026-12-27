# 项目流转图（给第一次接触 Next.js 的同学）

读完这份文档，你应该能回答三个问题：一个请求进来先到哪个文件、再到哪个文件；每个目录负责什么、谁能引用谁；新加一个页面要动哪几个文件。

---

## 0. 先理解 Next.js 的三个概念

| 概念 | 一句话 | 在本项目里 |
| --- | --- | --- |
| **文件即路由** | `app/` 下每个 `page.tsx` 就是一个页面，目录名就是 URL | 我们的 URL 规则复杂，所以对外 URL 由 `config/routes.ts` 管，`app/` 只是内部路径 |
| **Server Component（默认）** | 组件在服务端运行，可以直接 `await` 请求接口，代码不会发到浏览器 | `app/**/page.tsx`、`pc/pages`、`m/pages` 默认都是 |
| **Client Component** | 文件顶部写 `'use client'`，在浏览器运行，可以用 `useState`、`onClick` | `SearchBox`、`LoginForm`、`StockStatus` |

再加一个：**proxy.ts**（Next 16 以前叫 middleware.ts），所有页面请求进入页面之前都会先经过它，我们在这里决定"渲染 PC 还是 M、渲染哪个页面"。

---

## 1. 一次页面请求的完整流转

以手机访问商品详情为例：

```
 浏览器（iPhone）
 GET /diesel-heater-c_10321/vevor-diesel-air-heater-...-p_010918716540
   │
   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ ① CloudFront（CDN）                                                        │
│    CloudFront Function 按 cookie + UA 写入请求头 x-header-platform: m              │
│    缓存（键 = Host + x-header-platform）命中 → 直接返回 HTML，后面的步骤都不走        │
│    未命中 → 转发到 ALB → 某一个 pod                                         │
└───────────────────────────────────────────────────────────────────────────┘
   │
   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ ② src/proxy.ts  （每个页面请求都先到这里）                                   │
│                                                                           │
│   detectPlatform()          ← src/lib/platform.ts                          │
│     x-header-platform 头（线上 CloudFront Function 写入）> UA            │
│     > CloudFront 设备头 > UA，平板归 PC  →  'm'                             │
│                                                                           │
│   matchRoute(pathname)      ← src/lib/router/match.ts                      │
│     按顺序对比 src/config/routes.ts 里的 pattern                             │
│     命中 goods：'/:catSlug-c_:catId(\d+)/:slug-p_:id(\d+)'                   │
│     取出 { catSlug, catId: '10321', slug, id: '010918716540' }             │
│                                                                           │
│   hasPlatform(goods, 'm')?  platforms: ['pc','m'] → 是                      │
│     （不是 → 内部路径改成 /__not-found → 本端 404）                           │
│                                                                           │
│   toInternalPath()          page: '/goods/[catId]/[id]'                    │
│     → /goods/10321/010918716540                                           │
│                                                                           │
│   NextResponse.rewrite('/m/goods/10321/010918716540')                     │
│   Cache-Control: s-maxage=300（路由表 goods 的 cdn: '5m'）               │
│     地址栏不变，只是服务端内部换了个路径                                       │
└───────────────────────────────────────────────────────────────────────────┘
   │
   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ ③ Next.js 按内部路径找文件                                                   │
│    /m/goods/10321/010918716540                                            │
│     └→ src/app/{pc,m}/(main)/goods/[catId]/[id]/page.tsx                      │
│        params = { platform: 'm', catId: '10321', id: '010918716540' }      │
│                                                                           │
│    外面先套一层 src/app/{pc,m}/layout.tsx                               │
│      <html class="m">  +  globals.css                                     │
│    再套布局组 (main)/layout.tsx（括号目录不出现在 URL 里）                 │
│      platform === 'm' → <MainLayout>（m/layouts/MainLayout：Header+Footer）│
└───────────────────────────────────────────────────────────────────────────┘
   │
   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ ④ page.tsx（路由层：取数 + SEO + 选端）                                      │
│                                                                           │
│   assertPlatform('goods', 'm')   ← lib/router/guard.ts，第二道防线           │
│   getGoods(id)                   ← services/goods.ts                       │
│       │                                                                   │
│       ├ 没配 JAVA_API_BASE_URL → mocks/data.ts                             │
│       └ 配了 → http.get('/goods/0109…')  ← lib/request/index.ts            │
│                  请求拦截器：加 X-Request-Id、X-Site                         │
│                  fetch → Java API                                         │
│                  响应拦截器：{ code, data } 解包，code≠0 抛 HttpError         │
│                                                                           │
│   generateMetadata()  → title、canonical（两端共用，只写一次）               │
│   catId 和商品真实分类不一致 → 301 到正确 URL                                 │
│                                                                           │
│   platform === 'm'  →  <MGoods goods catId id />                          │
└───────────────────────────────────────────────────────────────────────────┘
   │
   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ ⑤ src/m/pages/goods/index.tsx（M 视图，只管长什么样）                         │
│     用到：components/Price（共用）、components/StockStatus（共用，CSR）       │
│          m/components/Icon、GoodsCard（M 私有）                             │
└───────────────────────────────────────────────────────────────────────────┘
   │
   ▼
 服务端输出完整 HTML（ISR：同时缓存 300 秒）
   │
   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│ ⑥ 浏览器                                                                   │
│    先显示服务端给的 HTML（首屏就是 M 版，不会闪 PC）                           │
│    再下载 JS，"激活"（hydrate）Client Component：                            │
│      SearchBox 可以输入、按钮可以点                                         │
│      StockStatus → hooks/useStock → apis/goods → clientHttp               │
│        → GET /api/bff/goods/stock?id=…                                    │
│        → src/app/api/bff/goods/stock/route.ts → services/goods.getStock   │
│        → 显示实时库存                                                       │
└───────────────────────────────────────────────────────────────────────────┘
```

同一个 URL 用电脑打开，只有两处不同：② 里 `detectPlatform()` 得到 `'pc'`，所以内部路径是 `/pc/goods/...`；④ 里选的是 `<PcGoods>`，外层是 `<PcLayout>`。取数、SEO、路由规则完全是同一份代码。

---

## 2. 目录职责与依赖方向

```
                        ┌──────────────────────────────┐
                        │ src/proxy.ts                 │  请求入口
                        └──────────────┬───────────────┘
                                       │ 用
                    ┌──────────────────▼───────────────────┐
                    │ config/routes.ts   统一路由表          │
                    │ lib/router/*       匹配 / 守卫         │
                    │ lib/platform.ts    识别 PC / M         │
                    └──────────────────▲───────────────────┘
                                       │ 用
┌──────────────────────────────────────┴───────────────────────────────────┐
│ app/{pc,m}/**/page.tsx   路由层：取数 + SEO + 渲染方式 + 选端            │
└──────┬───────────────────────────────┬───────────────────────────┬───────┘
       │ 调                             │ 传 props 给                │ 传 props 给
       ▼                               ▼                           ▼
┌──────────────┐               ┌──────────────┐            ┌──────────────┐
│ services/*   │               │ pc/          │   ✗ 互不    │ m/           │
│ 业务接口      │               │  pages/      │ ◀───────▶  │  pages/      │
└──────┬───────┘               │  components/ │   引用      │  components/ │
       │ 用                     │  icons/      │            │  icons/      │
       ▼                       │  styles/     │            │  styles/     │
┌──────────────┐               └──────┬───────┘            └──────┬───────┘
│ lib/request/ │                      │ 都可以用                    │
│ mocks/       │                      ▼                           ▼
└──────────────┘        ┌───────────────────────────────────────────────────┐
                        │ components/   两端共用组件                          │
                        │ utils/        纯函数（format、url、validate…）       │
                        │ types/        类型                                 │
                        │ styles/       variables.css、globals.css           │
                        └───────────────────────────────────────────────────┘
```

依赖规则（`pnpm lint` 会检查）：`pc/` 和 `m/` 互相不能引用；下面那一层公共目录不能引用 `pc/`、`m/`；`pc/pages`、`m/pages` 不直接调 `services`，数据由 `app/` 里的 page.tsx 取好后通过 props 传进来。

| 目录 | 放什么 | 不放什么 |
| --- | --- | --- |
| `app/` | 路由文件、`generateMetadata`、`revalidate`/`dynamic`；`app/api/` 是本站自己的接口（BFF） | 页面长什么样（JSX 细节） |
| `pc/`、`m/` | 本端的页面视图、私有组件、图标、样式 | 取数逻辑、两端都要用的东西 |
| `config/` | 路由表、环境变量 | 逻辑代码 |
| `lib/` | 和框架、基础设施相关的：请求库、路由匹配、端识别 | 业务代码 |
| `services/` | 服务端调 Java 的函数（SSR/ISR 页面、BFF 接口用） | UI |
| `apis/` | 浏览器调 `/api/bff/*` 的函数（CSR 用） | 服务端逻辑 |
| `hooks/` | 两端共用的数据 hooks（SWR），视图直接用 | UI |
| `utils/` | 纯函数，服务端 / 浏览器都能用 | 依赖 Next.js、React 的代码 |
| `components/` | 两端共用的组件，只出结构和 className | 写死的尺寸 |

---

## 3. 渲染方式时间线

```
            构建时（pnpm build）      用户第一次访问             之后的访问
            ───────────────────      ───────────────           ──────────────────────────
SSG         生成 HTML            →   直接返回                    直接返回
(login)

ISR         可选：预生成             生成 HTML 并缓存             缓存期内：直接返回缓存
(首页/商品)                                                    过期后：先返回旧缓存，后台重新生成
                                                               Java 通知改价：revalidateTag 立即失效

SSR         —                        每次都实时生成               每次都实时生成
(搜索/我的)

CSR         —                        HTML 里先是 loading          浏览器 JS 请求 /api/bff/* 后填充
(库存)
```

每个 page.tsx 顶部的注释写了它用哪种和为什么，对应的配置是：`export const revalidate = 300`（ISR）、`export const dynamic = 'force-dynamic'`（SSR）、`export const dynamic = 'force-static'`（SSG）。

---

## 4. 一个文件在哪儿运行？

```
只在服务端              服务端 + 浏览器都会运行             只在浏览器
───────────            ─────────────────────────           ─────────
proxy.ts               'use client' 组件                   useEffect 里的代码
app/**/page.tsx          （服务端先渲染一次 HTML，           onClick 等事件
app/api/**/route.ts       浏览器再 hydrate 一次）
services/*             utils/*（纯函数，哪里引用就在哪里跑）
lib/request/index.ts   lib/request/client.ts
lib/request/auth.ts    lib/request/core.ts
config/env.ts
```

带 `import 'server-only'` 的文件（services、lib/request/index、auth）如果被 Client Component 引用，构建会直接报错，防止 Java 地址、token 逻辑被打包到浏览器。

---

## 5. 新增一个页面的步骤

以新增"活动页 `/promotion/black-friday-a_123`"为例：

```
① src/config/routes.ts        登记
   promotion: { pattern: '/:slug-a_:id(\\d+)', page: '/promotion/[id]', platforms: ['pc', 'm'] },

② src/app/{pc,m}/promotion/[id]/page.tsx    路由层
   写渲染方式（revalidate）、generateMetadata、调 services、按 platform 选视图

③ src/services/promotion.ts                     取数（先在 mocks 里放假数据）

④ src/pc/pages/promotion/index.tsx              PC 视图
   src/m/pages/promotion/index.tsx              M 视图（只做一端就只建一个，路由表 platforms 同步改）

⑤ 链接：href 里加 promotion: (p) => buildPath(routes.promotion.pattern, p)

⑥ pnpm check:routes    校验路由表和文件一致
   pnpm lint           校验目录边界
```

---

## 6. 图标的流转

```
iconfont 网站（VEVOR-PC / VEVOR-M 项目）
   │  复制 Font class 链接
   ▼
pnpm icon //at.alicdn.com/t/c/font_3399028_xxx.css
   │  scripts/icon.mjs：按项目 id 判断端（icons.config.mjs）
   │  下载 css + 字体 → 改字体名 → 选择器加 .pc / .m 前缀 → 生成类型
   ▼
src/pc/icons/iconfont.css、iconfont.<hash>.woff2…、names.ts
   │
   ▼
src/pc/components/Icon   import iconfont.css + names.ts
   │
   ▼
<Icon name="icon-month_warranty_36" />   名字写错 TS 直接报错
```

---

## 7. 两种取数方式：服务端 vs 浏览器

```
服务端取数（SSR / ISR / SSG 页面）                浏览器取数（CSR）
────────────────────────────────               ──────────────────────────────────────────
app/{pc,m}/xxx/page.tsx                     pc/pages/xxx 或 m/pages/xxx（'use client'）
        │ await                                          │ useXxx()
        ▼                                                ▼
services/*.ts  ('server-only')                  hooks/*.ts（SWR）
        │                                                │
        ▼                                                ▼
lib/request  http / authHttp                    apis/*.ts → lib/request/client（clientHttp）
        │                                                │  fetch('/api/bff/...')，自动带 cookie
        │                                                ▼
        │                                       app/api/bff/**/route.ts（Next 服务端）
        │                                                │
        │                                                ▼
        │                                       services/*.ts（和左边是同一份）
        ▼                                                ▼
                         Java API（或 mocks/）
```

怎么选：数据要被搜索引擎收录、或者可以缓存（商品、分类、首页）→ 服务端取数；数据因人而异、实时变化、或者要交互后才加载（个人中心、库存、购物车）→ 浏览器取数。

为什么浏览器不直接调 Java：登录 token 存在 httpOnly cookie 里，前端 JS 读不到（防 XSS 偷 token）；同源请求也没有跨域问题；BFF 还可以把多个 Java 接口合并成一个、裁剪掉页面用不到的字段。

---

## 8. 2026-12-26 结构调整

- **两套页头页脚**：页面按布局分在 `app/{pc,m}/(main)/` 和 `app/{pc,m}/(checkout)/` 两个路由组里，分别使用 `pc|m/layouts/MainLayout`、`CheckoutLayout`。根布局 `app/{pc,m}/layout.tsx` 只负责 `<html>`、样式和第三方脚本。
- **多页站**：链接用 `@/components/Link`（普通 `<a>`），每次跳转整页加载，上文第 1 节 ⑥ 里"浏览器 hydrate"每个页面都会发生一次。详见 `docs/mpa.md`。
- **拆分部署**：线上 PC、M 是两组 pod（`APP_PLATFORM`），第 1 节 ② 里 `detectPlatform()` 在拆分部署时直接返回进程固定的端。详见 `docs/split.md`。

## 9. 2026-12-26 app 目录拆成 pc / m

`app/[platform]`（一个动态目录，页面里 `platform === 'm' ? … : …`）拆成了两个真实目录 `app/pc`、`app/m`：

```
proxy rewrite /m/goods/10321/0109…
   └→ src/app/m/layout.tsx                    M 根布局（html.m、m.scss、脚本）
       └→ src/app/m/(main)/layout.tsx          M 主站页头页脚
           └→ src/app/m/(main)/goods/[catId]/[id]/page.tsx
                 ├ loadGoodsPage(params)  ← src/loaders/goods.ts（两端共用：取数、404、301）
                 ├ goodsMetadata(params)  ← src/loaders/goods.ts（两端共用：SEO）
                 └ <Goods>                ← src/m/pages/goods
```

proxy 的内部路径（`/pc/...`、`/m/...`）不变，所以路由表、CDN、拆分部署都不受影响。
