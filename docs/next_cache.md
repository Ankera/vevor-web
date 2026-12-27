# Next.js 自身的缓存机制（详解）

> 适用版本：**Next.js 16.5.3**（本项目安装的版本）。文中的默认值、函数签名、响应头取值都已在 `node_modules/next` 源码里核对过。
> 本文讲 **Next.js 框架本身**的缓存原理和全部用法；本项目实际怎么用、Redis 怎么接、CDN 怎么配，见 `docs/cache.md`。

---

## 目录

1. 总览：Next 有几种缓存
2. 请求内去重（Request Memoization）
3. 数据缓存（Data Cache）
4. 整页缓存（Full Route Cache）
5. 客户端路由缓存（Router Cache）
6. 新一代缓存：Cache Components 与 `'use cache'`
7. 刷新缓存的 API
8. 缓存存在哪：缓存处理器（cacheHandler / cacheHandlers）
9. 开发模式与生产模式的差别
10. 页面到底是静态还是动态：判断规则速查
11. 响应头与调试
12. 常见误区
13. 版本变化（13 → 16）
14. 对照本项目
15. 缓存 key：带不带 `?` 后面的参数

---

## 1. 总览：Next 有几种缓存

```
                         ┌───────────────────────── 浏览器 ─────────────────────────┐
                         │  ⑤ 客户端路由缓存 Router Cache                             │
                         │     <Link> 跳转、前进后退时，复用已经拿到的页面数据（RSC）      │
                         └──────────────────────────────┬──────────────────────────┘
                                                        │ 请求
┌───────────────────────────────────────────────────────▼────────────────────────────────────┐
│ Next 服务端                                                                                   │
│                                                                                              │
│  ④ 整页缓存 Full Route Cache       一个路由渲染好的结果：HTML + RSC 数据 + 响应头                  │
│     命中 → 直接返回，不执行任何组件代码                                                           │
│        │ 没命中 / 过期                                                                         │
│        ▼                                                                                     │
│     渲染（执行 layout、page、generateMetadata …）                                               │
│        │                                                                                     │
│        ├─ ② 请求内去重 Request Memoization   同一次渲染里相同的 fetch / cache() 函数只执行一次        │
│        │                                                                                     │
│        ├─ ③ 数据缓存 Data Cache              fetch 的响应，跨请求、跨页面、跨部署持久保存            │
│        │                                                                                     │
│        └─ ⑥ 'use cache'（Cache Components）  函数 / 组件 / 整个页面的返回值（Next 16 新方式，需开启）│
│                                                                                              │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

| # | 名称 | 缓存什么 | 存在哪 | 活多久 | 作用 | 默认 |
| --- | --- | --- | --- | --- | --- | --- |
| ② | 请求内去重 | `fetch`（GET）的结果、`React.cache()` 包过的函数结果 | 当前这一次请求的内存 | 一次渲染 | 避免同一次渲染里重复请求 | 自动开启 |
| ③ | 数据缓存 | `fetch` 的响应 | 缓存处理器（默认 `.next/cache/fetch-cache` 磁盘 + 内存） | 直到过期或被刷新；**跨请求、跨部署** | 减少对后端接口的调用 | **16 版默认不缓存**，要显式开启 |
| ④ | 整页缓存 | 静态路由渲染好的 HTML + RSC | 缓存处理器（默认 `.next/server/app` 磁盘 + 内存） | 直到过期或被刷新；构建产物里的 SSG 页面随部署更新 | 不用每次渲染页面 | 静态路由自动开启 |
| ⑤ | 客户端路由缓存 | RSC 数据（页面片段） | 浏览器内存 | 页面会话期间，按 `staleTimes` | 客户端跳转、前进后退"秒开" | 动态页 0 秒、静态页 5 分钟 |
| ⑥ | `'use cache'` | 被标记的函数、组件、页面的返回值 | `cacheHandlers`（默认内存） | 按 `cacheLife` | 更细粒度的缓存 | 关闭（`cacheComponents: false`） |

②③④⑤ 是"经典模型"（13～16 都有），⑥ 是 Next 15 引入、16 正式可用的"新模型"。两套可以独立使用，开启 ⑥ 后渲染方式也会变化（第 6 节）。

---

## 2. 请求内去重（Request Memoization）

### 2.1 是什么

同一次服务端渲染过程中，**相同参数的 `fetch` GET 请求只真正发一次**，后面的调用直接拿第一次的结果。这是 React 提供的能力，Next 在 `fetch` 上自动开启。

```tsx
// layout.tsx、page.tsx、generateMetadata 里都调用了：
const goods = await fetch('https://java/goods/1').then((r) => r.json())
// 同一次请求里，只会真正请求 Java 一次
```

```
一次请求的渲染过程
  generateMetadata ── fetch('/goods/1') ──▶ 没有 → 真正请求 → 存入本次请求的内存
  layout           ── fetch('/goods/1') ──▶ 有 → 直接返回
  page             ── fetch('/goods/1') ──▶ 有 → 直接返回
渲染结束 → 清空
```

### 2.2 规则

| 项目 | 说明 |
| --- | --- |
| 范围 | **只在一次请求里**有效，渲染结束即丢弃；不同用户、不同请求之间不共享 |
| 生效位置 | Server Component 渲染树：`layout`、`page`、`generateMetadata`、`generateStaticParams` 以及它们调用的函数 |
| 不生效 | Route Handler（`app/api/**/route.ts`）里的 `fetch`；浏览器里的 `fetch`；`POST` 等非 GET 请求 |
| 判断"相同" | URL 和请求参数相同 |
| 与数据缓存的关系 | 独立。即使 `cache: 'no-store'`（不进数据缓存），同一次渲染里仍会去重 |
| 关闭 | 一般不需要；传 `signal`（AbortController）的请求不会被去重 |

### 2.3 非 fetch 的数据：`React.cache()`

不是用 `fetch` 取数据时（例如数据库查询、SDK、我们封装的函数），用 React 的 `cache()` 包一层得到同样的效果：

```ts
import { cache } from 'react'

export const getGoods = cache(async (id: string) => {
  return db.goods.findById(id)        // 同一次渲染里相同 id 只执行一次
})
```

- 参数按 `Object.is` 比较，传对象每次都是新对象就不会命中，尽量传字符串、数字。
- 只在 Server Component 里有效。
- 它**不是**跨请求的缓存。

---

## 3. 数据缓存（Data Cache）

### 3.1 是什么

把服务端 `fetch` 的**响应**持久保存起来，**跨请求、跨用户、跨部署**复用。可以理解为 Next 内置的"接口缓存"。

```ts
// 缓存 300 秒，并打上 tag，之后可以按 tag 刷新
await fetch('https://java/goods/1', { next: { revalidate: 300, tags: ['goods:1'] } })
```

### 3.2 Next 16 的默认行为（重要）

**Next 15 起，`fetch` 默认不缓存。** 源码里的判断逻辑可以概括为：

| 情况 | 结果 | 源码里的 cacheReason |
| --- | --- | --- |
| 显式 `cache: 'no-store'` | 不缓存 | — |
| 显式 `next: { revalidate: N }`（N > 0） | 缓存 N 秒 | `revalidate: N` |
| 显式 `next: { revalidate: false }` 或 `cache: 'force-cache'` | 永久缓存（直到被刷新） | — |
| **什么都没写，运行时请求** | **不缓存** | `auto no cache` |
| 什么都没写，**构建时预渲染**（`next build` 生成静态页面时） | 会缓存，并且结果固化进静态页面 | 隐式构建缓存 |
| `POST` 等非 GET，或带 `Authorization` / `Cookie` 请求头，在动态页面里 | 不缓存 | `auto no cache` |

结论：**想缓存就显式写 `next.revalidate`；不想缓存就显式写 `cache: 'no-store'`**。不写的话，构建时和运行时行为不一样，容易出错。

### 3.3 fetch 的缓存选项

| 写法 | 含义 |
| --- | --- |
| `cache: 'no-store'` | 每次都真正请求，不读也不写数据缓存 |
| `cache: 'force-cache'` | 有缓存就用，没有才请求，并永久保存 |
| `next: { revalidate: 300 }` | 缓存 300 秒；过期后**先返回旧数据，后台重新请求**（stale-while-revalidate） |
| `next: { revalidate: false }` | 永久缓存 |
| `next: { revalidate: 0 }` | 等同 `no-store` |
| `next: { tags: ['goods:1', 'goods'] }` | 给这条缓存打标签，之后用 `revalidateTag('goods:1', …)` 刷新；一条可以多个 tag |

`revalidate` 不是"每 300 秒自动刷新"，而是：

```
t=0    第一次请求 → 请求 Java → 缓存
t=100  请求 → 命中，返回缓存（新鲜）
t=350  请求 → 已过期 → 先返回旧数据（这个用户不用等），同时后台请求 Java 更新缓存
t=360  请求 → 返回新数据
（如果 t=300 之后一直没人访问，就一直不更新，也不消耗资源）
```

### 3.4 页面级统一设置：`fetchCache`

在页面或 layout 文件里导出，控制这个路由段里**所有 fetch** 的默认行为：

```ts
export const fetchCache = 'default-cache'
```

| 值 | 含义 |
| --- | --- |
| `'auto'`（默认） | 按上面 3.2 的默认规则 |
| `'default-cache'` | 没写缓存选项的 fetch 默认永久缓存（写了 `no-store` 的仍不缓存） |
| `'default-no-store'` | 没写缓存选项的 fetch 默认不缓存 |
| `'only-cache'` | 所有 fetch 必须可缓存；有 `no-store` 就报错 |
| `'force-cache'` | 强制所有 fetch 缓存（忽略 `no-store`） |
| `'only-no-store'` | 所有 fetch 必须不缓存；有 `force-cache` 就报错 |
| `'force-no-store'` | 强制所有 fetch 不缓存 |

一般不需要用，逐个请求显式写清楚更直观。

### 3.5 缓存的 key

由 **URL + 请求参数**（method、headers、body 等）计算哈希得到。所以：

- 同一个 URL，请求头不同（例如 `X-Site: us` 和 `X-Site: de`）是两条缓存。✅ 多站点天然隔离。
- **请求头全部参与 key**，只有 `traceparent`、`tracestate` 两个被排除（源码 `FETCH_CACHE_KEY_EXCLUDED_HEADERS`）。请求头里带了每次都变的值（随机 id、时间戳）→ 每次 key 不同 → 永远不命中。本项目可缓存请求的 requestId 因此改用 `traceparent` 传递（`src/lib/request/index.ts`）。
- `fetchCacheKeyPrefix`（next.config）可以给所有 key 加前缀。

### 3.6 数据缓存会影响页面的缓存时间

**页面的实际缓存时间 = 页面 `revalidate` 和页面里所有 fetch 的 `revalidate` 中最小的那个。**

```tsx
export const revalidate = 300                 // 页面写 300 秒

await fetch(a, { next: { revalidate: 60 } })  // 其中一个请求只缓存 60 秒
// → 这个页面实际 60 秒就过期
```

更严重的是：

```tsx
export const revalidate = 300
await fetch(b, { cache: 'no-store' })         // 页面里有一个不缓存的请求
// → 整个页面变成动态页面（每次请求都渲染），页面级缓存失效
```

所以 ISR 页面里**不要**有 `no-store` 的请求；实时数据（库存）放到浏览器里请求。

### 3.7 不是 fetch 的数据：`unstable_cache`

数据库查询、第三方 SDK 不走 `fetch`，可以用 `unstable_cache` 放进数据缓存：

```ts
import { unstable_cache } from 'next/cache'

const getGoods = unstable_cache(
  async (id: string) => db.goods.findById(id),
  ['goods'],                                   // key 前缀
  { revalidate: 300, tags: ['goods'] },
)
```

名字带 `unstable_`，官方推荐的新方式是 `'use cache'`（第 6 节）。本项目所有数据都通过 `fetch` 调 Java，用不到它。

### 3.8 存在哪

| 配置 | 位置 |
| --- | --- |
| 默认 | `.next/cache/fetch-cache/<key>`（磁盘）+ 进程内存（`cacheMaxMemorySize`，默认 50MB，LRU） |
| 配置了 `cacheHandler` | 由你的处理器决定（本项目：Redis，见 `docs/cache.md`） |

数据缓存**跨部署保留**（磁盘目录不清就一直在）；容器部署时容器换了就没了，除非用共享存储。

---

## 4. 整页缓存（Full Route Cache）

### 4.1 是什么

路由渲染好的结果，下次请求直接返回，不再执行任何组件。缓存的内容：

| 文件 | 内容 | 用途 |
| --- | --- | --- |
| `.html` | 页面 HTML | 直接打开页面时返回 |
| `.rsc` | React Server Component 数据 | 客户端 `<Link>` 跳转时返回 |
| `.meta` | 状态码、响应头（含这个页面用到的 tag）、缓存时间 | |
| `.segments/` | 各路由片段的 RSC 数据 | 预加载用 |

只有**静态路由**才有整页缓存。动态路由每次都渲染。

### 4.2 静态还是动态

`next build` 时 Next 会尝试渲染每个路由：

- 渲染过程中**没有**用到任何"请求相关"的东西 → **静态路由**：构建时生成 HTML，存进整页缓存。
- 用到了 → **动态路由**：不生成，每次请求时渲染。

**会让路由变成动态的**：

| 写法 | 原因 |
| --- | --- |
| `cookies()`、`headers()` | 依赖请求 |
| 页面使用 `searchParams` | 依赖 URL 查询参数 |
| `connection()`（或旧的 `unstable_noStore()`） | 显式声明"等到请求时才执行" |
| `fetch` 带 `cache: 'no-store'` / `revalidate: 0` | 数据不能缓存 → 页面不能缓存（3.6） |
| `export const dynamic = 'force-dynamic'` | 显式声明 |
| `export const revalidate = 0` | 显式声明 |
| `draftMode()` 开启时 | 预览模式 |

**静态路由的两种**：

| | SSG | ISR |
| --- | --- | --- |
| 写法 | 没有 `revalidate`（或 `false`），或 `dynamic = 'force-static'` | `export const revalidate = 300` |
| 生成时机 | 构建时 | 构建时（或首次访问时），之后定期重新生成 |
| 更新 | 重新部署，或手动刷新 | 过期后后台重新生成；手动刷新 |

### 4.3 路由段配置（Route Segment Config）

在 `page.tsx` / `layout.tsx` / `route.ts` 里导出：

| 配置 | 可选值 | 作用 |
| --- | --- | --- |
| `dynamic` | `'auto'`（默认）、`'force-dynamic'`、`'force-static'`、`'error'` | `force-dynamic`：每次渲染；`force-static`：强制静态，`cookies()` 等返回空值；`error`：如果用到动态函数就构建报错（用来保证页面一定是静态的） |
| `revalidate` | `false`（默认）、`0`、秒数 | 整页缓存时间（ISR） |
| `fetchCache` | 见 3.4 | 页面内 fetch 的默认缓存 |
| `dynamicParams` | `true`（默认）、`false` | `generateStaticParams` 没列出的参数：`true` 首次访问时生成；`false` 直接 404 |
| `runtime` | `'nodejs'`（默认）、`'edge'` | |
| `preferredRegion`、`maxDuration` | | 部署平台相关 |

规则：

- 这些必须是**字面量**导出（`export const revalidate = 300`），不能从别的文件导入或计算，因为构建时要静态分析。
- layout 和 page 都写了时，`revalidate` 取最小值；`dynamic` 以更"动态"的为准。

### 4.4 动态参数路由：`generateStaticParams`

```tsx
// app/goods/[id]/page.tsx
export const revalidate = 300
export async function generateStaticParams() {
  return [{ id: '1' }, { id: '2' }]   // 构建时只生成这两个
}
```

| `generateStaticParams` 返回 | `dynamicParams` | 效果 |
| --- | --- | --- |
| 列表 | `true`（默认） | 列表里的构建时生成；其他 id 首次访问时生成并缓存 |
| 列表 | `false` | 列表里的生成；其他 id 返回 404 |
| `[]` | `true` | 构建时一个都不生成，**全部首次访问时生成并缓存**（商品多时常用） |
| 不导出这个函数 | — | 该路由是动态的（除非有其他配置让它静态） |

### 4.5 ISR 完整时间线

```
next build
  └ 生成首页 HTML（构建时预渲染），写入整页缓存

t=0      请求 /  → 命中（HIT）→ 直接返回构建时的 HTML
t=299    请求 /  → 命中（HIT）
t=301    请求 /  → 已过期 → 先返回旧 HTML（STALE），同时后台重新渲染
t=302    请求 /  → 后台渲染完成 → 返回新 HTML（HIT）

on-demand：Java 调 revalidateTag('goods:list', …)
t=400    请求 /  → 页面用到的 tag 已失效 → 重新渲染（MISS 或 REVALIDATED），返回新 HTML
```

后台重新渲染时如果失败（接口报错），**继续返回旧页面**，不会把错误页存进缓存，下次过期再试。

### 4.6 Next 输出的 Cache-Control

Next 根据页面的缓存时间自动输出（源码 `getCacheControlHeader`）：

| 页面 | Cache-Control |
| --- | --- |
| SSR（动态） | `private, no-cache, no-store, max-age=0, must-revalidate` |
| ISR `revalidate = 300` | `s-maxage=300, stale-while-revalidate=31535700` |
| SSG | `s-maxage=31536000`（1 年）, `stale-while-revalidate=…` |
| 开发模式 | `no-store` |
| 渲染出错（500） | `private, no-cache, no-store, max-age=0, must-revalidate` |

`stale-while-revalidate` = `expireTime`（next.config，默认 31536000 秒 = 1 年）− `revalidate`。

**如果响应里已经有 `Cache-Control`（例如在 proxy / middleware 里设置的），Next 不会覆盖**（出错和开发模式除外）。本项目利用这一点按路由表输出 CDN 缓存时间。

### 4.7 存在哪

| 配置 | 位置 |
| --- | --- |
| 默认 | `.next/server/app/<路径>.html / .rsc / .meta`（磁盘，`isrFlushToDisk` 默认 true）+ 内存（`cacheMaxMemorySize` 50MB） |
| 配置了 `cacheHandler` | 由处理器决定 |

构建时生成的页面在 `.next/server/app/` 里并且打进镜像；构建产物里还有 `.next/prerender-manifest.json`，记录每个预渲染路由的 `revalidate`、tag 等。

---

## 5. 客户端路由缓存（Router Cache）

### 5.1 是什么

用 `<Link>`（`next/link`）或 `router.push()` 在站内跳转时，浏览器只请求新页面的 RSC 数据（`?_rsc=…`），并把拿到的数据**缓存在浏览器内存**里。再次访问、前进后退时直接用缓存，不再请求服务器。

```
首页 ──<Link>──▶ 商品 A（请求 RSC，缓存）──▶ 后退到首页（用缓存，秒开）──▶ 再进商品 A（缓存未过期则直接用）
```

### 5.2 缓存多久：`staleTimes`

```ts
// next.config.ts
experimental: { staleTimes: { dynamic: 0, static: 300 } }   // 默认值
```

| 页面类型 | 默认 | 含义 |
| --- | --- | --- |
| 动态页面 | 0 秒 | 每次跳转都重新请求（前进后退仍复用） |
| 静态页面 / 预加载的部分 | 300 秒 | 5 分钟内跳转直接用缓存 |

另外：

- **预加载**：视口里的 `<Link>` 会自动预加载静态页面，用户点击时已经在缓存里。
- **前进后退**始终复用缓存（保证体验一致）。
- 整页刷新、关闭标签页后清空。

### 5.3 怎么让它失效

| 方式 | 场景 |
| --- | --- |
| `router.refresh()` | 客户端：重新请求当前页面（不清服务端缓存） |
| Server Action 里调用 `revalidatePath` / `updateTag` / `refresh()` | 提交表单后让客户端缓存失效、页面更新 |
| `cookies().set()` / `delete()`（Server Action 里） | 会让客户端缓存失效 |

### 5.4 本项目

**不存在这一层**：本项目是多页站，不用 `next/link` / `useRouter`，每次跳转都是整页加载（`docs/mpa.md`）。

---

## 6. 新一代缓存：Cache Components 与 `'use cache'`

### 6.1 背景

经典模型的问题：缓存以"整个路由"为单位。页面里只要有一点动态内容（例如读了 cookie 显示"Hi, 张三"），整页就变成动态，失去整页缓存。

新模型（Next 15 实验，16 正式）：**缓存的单位变成任意函数或组件**，同一个页面里可以一部分缓存、一部分动态。配合"部分预渲染"（PPR）：静态外壳立即返回，动态部分流式补上。

### 6.2 开启

```ts
// next.config.ts
const nextConfig = { cacheComponents: true }   // 默认 false
```

开启后行为变化很大：

- **默认所有数据都是动态的**（不缓存），需要缓存的地方显式写 `'use cache'`。
- 动态部分必须放在 `<Suspense>` 里，否则构建报错（Next 要知道哪里可以先返回外壳）。
- `export const dynamic`、`revalidate`、`fetchCache` 这些路由段配置不再使用（用 `'use cache'` + `cacheLife` 代替）。

### 6.3 `'use cache'` 的三种位置

```tsx
// 1. 整个文件：文件里所有导出的函数 / 组件都缓存
'use cache'
export default async function Page() { … }

// 2. 组件
async function Recommend() {
  'use cache'
  const list = await getRecommend()
  return <List items={list} />
}

// 3. 函数
export async function getGoods(id: string) {
  'use cache'
  cacheLife('minutes')
  cacheTag(`goods:${id}`)
  return fetch(`https://java/goods/${id}`).then((r) => r.json())
}
```

- **缓存 key** 自动由函数参数（以及闭包里引用的变量）生成，参数必须可序列化。
- 被缓存的函数里**不能**直接用 `cookies()`、`headers()`（这些是请求相关的），需要的话在外面读取后作为参数传进去。

### 6.4 `cacheLife`：缓存多久

三个时间：

| 字段 | 含义 |
| --- | --- |
| `stale` | 客户端（Router Cache）可以直接用多久，不问服务器 |
| `revalidate` | 服务端超过这个时间后，下次请求时后台重新计算（先返回旧的） |
| `expire` | 超过这个时间没人访问，彻底过期，下次请求要等重新计算 |

内置档位（源码 `config-shared.js` 的默认值）：

| 档位 | stale | revalidate | expire |
| --- | --- | --- | --- |
| `default` | 5 分钟 | 15 分钟 | 永不（实际按 1 年） |
| `seconds` | 30 秒 | 1 秒 | 1 分钟 |
| `minutes` | 5 分钟 | 1 分钟 | 1 小时 |
| `hours` | 5 分钟 | 1 小时 | 1 天 |
| `days` | 5 分钟 | 1 天 | 1 周 |
| `weeks` | 5 分钟 | 1 周 | 30 天 |
| `max` | 5 分钟 | 30 天 | 永不（实际按 1 年） |

自定义：

```ts
cacheLife({ stale: 60, revalidate: 300, expire: 3600 })
// 或在 next.config.ts 里定义档位：cacheLife: { product: { stale: 60, revalidate: 300, expire: 86400 } }
```

嵌套时，外层的缓存时间不会长于内层（取最小）。

### 6.5 `cacheTag`：打标签

```ts
cacheTag('goods:1', 'goods')   // 之后 revalidateTag / updateTag 按 tag 刷新
```

### 6.6 三种变体

| 写法 | 存在哪 | 适用 |
| --- | --- | --- |
| `'use cache'` | `cacheHandlers.default`（默认：进程内存） | 通用 |
| `'use cache: remote'` | `cacheHandlers.remote`（需要配置，如 Redis） | 多实例共享 |
| `'use cache: private'` | 只缓存在浏览器端（可以用 cookies 等） | 因人而异的数据 |

### 6.7 和经典模型的对照

| 经典模型 | 新模型 |
| --- | --- |
| `export const revalidate = 300`（整页） | 页面或组件里 `'use cache'` + `cacheLife(...)` |
| `fetch(…, { next: { revalidate, tags } })` | 函数里 `'use cache'` + `cacheLife` + `cacheTag` |
| `unstable_cache` | `'use cache'` |
| `dynamic = 'force-dynamic'` | 默认就是动态，放进 `<Suspense>` |
| `cacheHandler`（单数） | `cacheHandlers`（复数：default / remote） |

### 6.8 本项目为什么暂不开启

1. 开启后渲染模型整体变化（默认动态、强制 Suspense 边界、路由段配置失效），所有页面都要改。
2. 我们的个性化内容已经放到浏览器里请求（CSR），页面本身都是"所有人一样"，经典的整页缓存 + CDN 已经足够。
3. CDN 按路由缓存时间、多页站、Redis 缓存处理器都是基于经典模型设计的。

什么时候值得考虑：页面里出现大量"大部分相同、一小块因人而异、又必须服务端渲染（SEO）"的内容时。迁移时需要另外实现 `cacheHandlers` 的 Redis 版本（接口与 `cacheHandler` 不同）。

---

## 7. 刷新缓存的 API

| API | 在哪用 | 刷新什么 | 说明 |
| --- | --- | --- | --- |
| `revalidateTag(tag, profile)` | Server Action、Route Handler | 带这个 tag 的数据缓存、整页缓存、`'use cache'` 缓存 | **Next 16 必须传第二个参数**（见下） |
| `updateTag(tag)` | **只能**在 Server Action | 同上，立即失效，并让当前页面立即拿到新数据 | "读到自己刚写的"：提交表单后马上看到结果 |
| `revalidatePath(path, type?)` | Server Action、Route Handler | 某个路径的整页缓存（及其数据） | `type: 'page'` 只刷这个页面，`'layout'` 连同下面所有页面；动态路由写模式如 `'/goods/[id]'` 需要配 type |
| `refresh()` | 只能在 Server Action | 只刷新客户端当前路由，不动服务端缓存 | |
| `router.refresh()` | 浏览器 | 重新请求当前页面的 RSC，不清服务端缓存 | |
| `connection()` / `unstable_noStore()` | 渲染时 | 不是刷新，而是声明"这里是动态的" | |

### 7.1 `revalidateTag` 的第二个参数（Next 16 变化）

```ts
revalidateTag('goods:1', 'max')          // 推荐：标记为过期，下次访问先返回旧的、后台重新生成（stale-while-revalidate）
revalidateTag('goods:1', { expire: 0 })  // 立即失效：下次访问必须重新生成（用户要等）
revalidateTag('goods:1', 'hours')        // 任意 cacheLife 档位 / 自定义对象
```

| 写法 | 下次访问 | 适合 |
| --- | --- | --- |
| `'max'` | 先返回旧内容，后台更新 | 内容更新，不着急（运营位、描述） |
| `{ expire: 0 }` | 等重新生成，拿到最新 | 改价、下架这类必须马上生效的 |

旧写法 `revalidateTag('goods:1')`（只有一个参数）在 16 已废弃。本项目 `/api/revalidate` 的 `mode` 参数就是对应这两种（`immediate` → `{ expire: 0 }`，`stale` → `'max'`）。

### 7.2 tag 是怎么关联到页面的

渲染页面时，页面里所有 fetch / `'use cache'` 用到的 tag 都会记到这个页面的缓存上（`.meta` 里的 `x-next-cache-tags`）。所以 `revalidateTag('goods:1', …)` 会同时让：

- 这条 fetch 的数据缓存失效；
- **所有用到过这条数据的页面**的整页缓存失效（商品详情、首页推荐位…）。

另外每个路径还有隐式 tag（例如 `_N_T_/goods/1`），`revalidatePath` 就是通过它实现的。

### 7.3 多实例注意

默认实现里，"哪些 tag 什么时候失效"记在**当前进程内存**里（源码 `tags-manifest.external.js` 是一个内存 Map）。多实例部署时只对收到请求的那个实例生效——这就是本项目要自己写 Redis 缓存处理器、把失效记录放到 Redis 的原因（`docs/cache.md` 第 7 节）。

---

## 8. 缓存存在哪：缓存处理器

### 8.1 两种处理器

| 配置 | 负责 | 接口 |
| --- | --- | --- |
| `cacheHandler`（单数，文件路径） | ③ 数据缓存 + ④ 整页缓存（以及图片优化缓存） | `get(key, ctx)`、`set(key, data, ctx)`、`revalidateTag(tags, durations)`、`resetRequestCache()` |
| `cacheHandlers`（复数，对象） | ⑥ `'use cache'` | `default`、`remote` 等，各自一个处理器；接口不同（`get`、`set`、`refreshTags`、`getExpiration`、`updateTags`） |

```ts
// next.config.ts
cacheHandler: require.resolve('./cache-handler.mjs'),   // 本项目：Redis（docs/cache.md）
cacheMaxMemorySize: 0,                                    // 关闭内置内存缓存（否则每个实例先读自己的内存）
cacheHandlers: { remote: require.resolve('./use-cache-handler.mjs') },   // 只有用 'use cache: remote' 时需要
```

### 8.2 处理器收到的数据

`set(key, data)` 的 `data.kind`：

| kind | 内容 |
| --- | --- |
| `APP_PAGE` | 页面：`html`、`rscData`（Buffer）、`segmentData`（Map）、`status`、`headers`（含 tag） |
| `APP_ROUTE` | 静态 Route Handler 的响应：`body`、`status`、`headers` |
| `FETCH` | fetch 响应：`data`（headers、body、status、url）、`revalidate`、`tags` |
| `IMAGE` | 图片优化结果 |
| `REDIRECT`、`PAGES` | 重定向、Pages Router 页面 |

`get()` 返回 `{ value, lastModified, cacheControl }`；返回 `lastModified: -1` 表示"已过期，先返回旧的并后台更新"；返回 `null` 表示没缓存。

### 8.3 相关配置

| 配置 | 默认 | 说明 |
| --- | --- | --- |
| `cacheMaxMemorySize` | 50MB | 内置内存缓存大小；`0` 关闭 |
| `isrFlushToDisk` | true | 整页缓存是否写磁盘 |
| `fetchCacheKeyPrefix` | `''` | 数据缓存 key 前缀 |
| `expireTime` | 31536000（1 年） | 影响输出的 `stale-while-revalidate` |
| `cacheLife` | 第 6.4 节的档位 | 自定义档位 |
| `experimental.staleTimes` | `{ dynamic: 0, static: 300 }` | 客户端路由缓存 |

---

## 9. 开发模式与生产模式的差别

| | `next dev` | `next build && next start` |
| --- | --- | --- |
| 整页缓存 | 不使用，每次请求都渲染 | 使用 |
| 数据缓存 | fetch 缓存仍会生效（方便开发时不反复打接口），可在浏览器强制刷新时跳过 | 使用 |
| 响应头 | `Cache-Control: no-store` | 按页面输出 |
| 静态 / 动态判断 | 不判断 | 构建时判断，构建日志列出每个路由 |
| 自定义缓存处理器 | 本项目不启用 | 启用 |

所以**缓存相关的问题必须用生产模式验证**：`pnpm build && pnpm start`（或 `start:pc` / `start:m`）。

---

## 10. 页面到底是静态还是动态：速查

### 10.1 看构建日志

```
Route (app)                          Revalidate  Expire
┌ ○ /pc/login                                            ○ 静态（SSG）
├ ● /pc                               5m         1y      ● 预渲染 + ISR（5 分钟）
├ ● /pc/goods/[catId]/[id]            5m         1y        （generateStaticParams 返回 [] → 首次访问生成）
├ ƒ /pc/search/[keyword]                                 ƒ 动态（每次渲染）
└ ƒ /api/bff/user/profile                                ƒ 动态接口
```

### 10.2 判断流程

```
页面或 layout 写了 dynamic = 'force-dynamic' / revalidate = 0？ ──是──▶ 动态
        │否
写了 dynamic = 'force-static'？ ──是──▶ 静态（cookies() 等返回空值）
        │否
渲染时用到了 cookies() / headers() / searchParams / connection()？ ──是──▶ 动态
        │否
有 fetch 是 no-store / revalidate 0？ ──是──▶ 动态
        │否
动态参数路由，且没有 generateStaticParams？ ──是──▶ 动态
        │否
静态：有 revalidate（或 fetch 有 revalidate）→ ISR，取最小值；否则 SSG
```

想**保证**某个页面一定是静态的：`export const dynamic = 'error'`，一旦有人加了动态代码，构建直接报错。

### 10.3 Route Handler（`route.ts`）

- Next 15 起，`GET` 处理函数**默认不缓存**（每次执行）。
- 要缓存：`export const dynamic = 'force-static'` 或 `export const revalidate = N`（不能读请求相关的东西）。
- `POST`、`PUT` 等永远不缓存。
- 本项目的 BFF 接口都是动态的；`robots.ts`、`sitemap.ts` 这类元数据路由可以静态或 ISR。

---

## 11. 响应头与调试

### 11.1 响应头

| 响应头 | 值 | 含义 |
| --- | --- | --- |
| `x-nextjs-cache` | `HIT` | 整页缓存命中 |
| | `STALE` | 返回了过期的缓存，后台正在重新生成 |
| | `MISS` | 没有缓存，刚刚渲染 |
| | `REVALIDATED` | 按需刷新后重新生成 |
| 没有 `x-nextjs-cache` | — | 动态页面（不走整页缓存） |
| `Cache-Control` | 见 4.6 | |
| `x-nextjs-prerender` | `1` | 这是预渲染的结果 |

```bash
curl -sI http://localhost:3000/ | grep -iE "x-nextjs-cache|cache-control"
```

### 11.2 调试开关

| 方式 | 作用 |
| --- | --- |
| `NEXT_PRIVATE_DEBUG_CACHE=1 pnpm start` | 打印缓存读写、tag 失效的详细日志 |
| next.config `logging: { fetches: { fullUrl: true } }` | 开发模式下打印每个 fetch 是否命中缓存（`cache: HIT / MISS / SKIP` 及原因） |
| 构建日志的路由表 | 确认静态 / 动态 / ISR |
| `.next/prerender-manifest.json` | 查看预渲染路由的 revalidate、tag |
| `.next/server/app/`、`.next/cache/fetch-cache/` | 默认处理器下直接查看缓存文件 |

---

## 12. 常见误区

| # | 误区 | 事实 |
| --- | --- | --- |
| 1 | `revalidate: 300` 就是每 5 分钟自动刷新 | 过期后**有人访问**才后台刷新；没人访问就不刷新 |
| 2 | fetch 默认会缓存 | Next 15 起运行时默认**不缓存**；构建时会缓存并固化进页面 |
| 3 | 页面写了 `revalidate = 300` 就一定是 300 秒 | 取页面和里面 fetch 的最小值；有 `no-store` 的 fetch 整页变动态 |
| 4 | 页面里读一下 cookie 没关系 | 整页变动态，失去整页缓存；用户相关数据放浏览器请求，或用 `'use cache: private'` |
| 5 | `revalidatePath('/goods/1')` 会刷新 CDN | 只刷新 Next 自己的缓存；CDN 要单独失效 |
| 6 | 开发模式下缓存正常就没问题 | 开发模式不走整页缓存，必须用生产模式验证 |
| 7 | 多实例下 `revalidateTag` 自动全部生效 | 默认只影响收到请求的实例，需要共享的缓存处理器 |
| 8 | 请求内去重能减少不同用户之间的重复请求 | 只在一次请求内有效；跨请求要靠数据缓存 |
| 9 | 请求头不影响缓存 | 请求头参与数据缓存的 key；每次变化的请求头（随机 id、时间戳）会让缓存永远不命中 |
| 10 | 带登录 token 的请求也可以随便缓存 | 显式写了 `revalidate` 的话会被缓存并给所有人用，造成数据泄露；带用户身份的请求一律 `no-store` |
| 11 | 后台重新生成失败会把错误页缓存起来 | 不会，继续返回旧页面 |
| 12 | `revalidateTag('x')` 一个参数就行 | Next 16 必须传第二个参数（`'max'` 或 `{ expire: 0 }` 等） |

---

## 13. 版本变化（13 → 16）

| 版本 | 变化 |
| --- | --- |
| 13（App Router 推出） | 四层缓存模型；**fetch 默认永久缓存**；GET Route Handler 默认缓存；客户端路由缓存动态页 30 秒 |
| 14 | 同上；`unstable_cache`；`staleTimes` 实验配置 |
| 15 | **fetch 默认不缓存**；**GET Route Handler 默认不缓存**；客户端路由缓存动态页默认 0 秒；`'use cache'`、`dynamicIO` 实验 |
| 16 | `cacheComponents`（取代 `dynamicIO`）、`'use cache'`、`cacheLife`、`cacheTag` 正式；`revalidateTag(tag, profile)` 必须第二个参数；新增 `updateTag`、`refresh`；`middleware` 改名 `proxy` |

网上很多文章基于 13/14，"fetch 默认缓存"等说法在 16 已不成立。

---

## 14. 对照本项目

| Next 缓存 | 本项目用不用 | 怎么用 | 文件 |
| --- | --- | --- | --- |
| ② 请求内去重 | ✅ | `loaders` 里用 `React.cache()`，`generateMetadata` 和页面共用一次请求 | `src/loaders/*.ts` |
| ③ 数据缓存 | ✅ | 可缓存的请求显式写 `next: { revalidate, tags }`；用户相关、实时的显式 `no-store` | `src/services/*.ts`、`src/lib/request` |
| ④ 整页缓存 | ✅ | 首页、分类、商品 ISR；登录注册等 SSG；搜索、`/me` SSR | `src/app/{pc,m}/**/page.tsx` |
| ⑤ 客户端路由缓存 | ❌ | 多页站，不用 `next/link` | `docs/mpa.md` |
| ⑥ `'use cache'` | ❌ 暂不开启 | 理由见 6.8 | — |
| 刷新 | ✅ | `/api/revalidate` → `revalidateTag(tag, 'max' 或 { expire: 0 })`、`revalidatePath` | `src/app/api/revalidate/route.ts` |
| 缓存处理器 | ✅ | `cacheHandler` → Redis（`REDIS_CACHE` 开关），`cacheMaxMemorySize: 0` | `cache-handler.mjs`、`cache-handler/core.mjs` |
| Cache-Control | ✅ 自己输出 | proxy 按路由表 `cdn` 写，Next 不覆盖 | `src/proxy.ts`、`src/lib/router/cdn.ts` |

已修复的问题（误区 9）：原来 `http` 实例给每个请求加随机 `X-Request-Id`，会让数据缓存永远不命中。现在可缓存请求用 `traceparent`（Next 不算进缓存 key）传递请求 id，不缓存的请求仍用 `X-Request-Id`。需要和 Java 约定：同时识别 `X-Request-Id` 和 `traceparent`（`docs/logging.md` 第 4 节）。

---

## 15. 缓存 key：带不带 `?` 后面的参数

每一层缓存的 key 不一样：

| 缓存 | key 由什么组成 | 带不带查询参数 |
| --- | --- | --- |
| ① CDN（CloudFront） | 缓存策略里配置的：域名 + `x-header-platform` + 路径 + **白名单里的查询参数** | 只带白名单里的（本项目白名单只有 `_rsc`，即不带） |
| ② 请求内去重 | fetch 的 URL + 参数 | 带（fetch 的 URL 里有就算） |
| ③ 数据缓存 | fetch 的 URL（含查询参数）+ method + **请求头**（除 traceparent / tracestate）+ body | **带**：`/goods?id=1` 和 `/goods?id=2` 是两条 |
| ④ 整页缓存 | **页面路径**（rewrite 之后的内部路径，如 `/m/goods/10321/0109…`） | **不带**：只按路径存。页面一旦读取 `searchParams`，就不再进整页缓存（变成动态页面） |
| ⑤ 客户端路由缓存 | 路径 + 查询参数 | 带 |
| Redis（本项目缓存处理器） | 页面：`page:<版本>:<路径>`；数据：`fetch:<上面③的哈希>` | 同 ④、③ |

### 15.1 问题：广告链接的追踪参数

```
https://www.vevor.com/…-p_0109…?utm_source=google&utm_campaign=xmas&gclid=Cj0KCQ…
https://www.vevor.com/…-p_0109…?utm_source=facebook&fbclid=IwAR…
```

- 如果 CDN 缓存键包含全部查询参数 → 每个 gclid 都不同 → **同一个商品被拆成无数份缓存，CDN 几乎不命中**，全部回源。
- 如果页面读取 `searchParams` → 页面变成动态，**整页缓存失效**。

### 15.2 本项目的做法

1. **路由表声明白名单**：`src/config/routes.ts` 每个路由可以写 `query: ['page', 'sort']`，不写 = 页面不用任何查询参数（目前所有页面都不用）。
2. **proxy 去掉白名单以外的参数**：rewrite 到内部路径时只保留白名单参数，并按名字排序；`utm_*`、`gclid`、`fbclid` 等追踪参数即使在白名单里也会去掉（`src/lib/router/query.ts`）。
3. **CDN 缓存键只放白名单参数**（`docs/cdn.md` 3.3）。
4. **浏览器地址栏不变**，GTM / GA / 广告像素在前端照样能读到 `utm_*`、`gclid`，归因统计不受影响。

### 15.3 以后需要参数的页面（筛选、排序、分页）

| 做法 | 例子 | 缓存 |
| --- | --- | --- |
| **参数放进路径**（需要 SEO 时推荐） | `/diesel-heater-c_10321/page-2` | 每个组合一个路径，整页缓存、CDN 都能用；路由表加一条 pattern |
| **查询参数 + 白名单** | `?page=2&sort=price`，路由表 `query: ['page', 'sort']` | CDN 按白名单参数缓存；页面读 `searchParams` 会变动态，靠数据缓存挡住 Java |
| **浏览器里请求**（筛选面板、无 SEO 需求） | 页面骨架静态，结果 CSR 调 BFF | 整页缓存不受影响 |

新增参数时同时改：路由表 `query`、CloudFront 缓存策略的查询参数白名单。
