# 多页站（MPA）：每次跳转整页加载

## 1. 问题

Next.js App Router 默认是**单页应用（SPA）式跳转**：用 `<Link>` 点击后，浏览器不重新加载页面，只请求新页面的数据（`?_rsc=...`），在页面里替换内容。结果：

- 页头页脚（layout）不会重新渲染，看起来"头部没有更新"。
- `vcr.js`、GTM 这类"页面加载时执行一次"的脚本不会再执行，**页面浏览（page_view）统计丢失**。

我们要和现在的 Laravel Blade 一样：**每次跳转都是一次完整的页面加载**。

## 2. 做法

| 改动 | 说明 |
| --- | --- |
| `src/components/Link.tsx` | 代替 `next/link`，输出普通 `<a href>`，点击后浏览器整页加载。用法和 next/link 一样 |
| `src/lib/navigate.ts` | 代替 `useRouter().push()`：`navigate(href.search('ice'))`；`{ replace: true }` 不留历史记录 |
| `src/components/ThirdPartyScripts.tsx` | vcr.js、GTM 放在 `<body>` 里，每次页面加载执行一次 |
| `eslint.config.mjs` | 禁止 `import Link from 'next/link'`、`next/form`、`useRouter`，写了会直接报错 |

页面渲染方式不变：每次整页请求，服务端照常 SSR / ISR / SSG 输出完整 HTML，CDN 照常缓存。变的只是"浏览器怎么从 A 页面到 B 页面"。

```
SPA（Next 默认）                                   MPA（我们现在）
───────────────────────────────                  ───────────────────────────────
点击 <Link>                                        点击 <a>
  → fetch /goods/xxx?_rsc=… （React 数据）           → 浏览器请求 /goods/xxx（完整 HTML）
  → 页面里替换内容，layout 保留                         → 整个页面重新加载
  → <head> 脚本不再执行                              → <head>、<body> 里的脚本重新执行
  → GTM 需要监听"历史记录变化"才能统计                    → GTM 自然产生一次 page_view
```

`vcr.js` 原来写在 `</body>` 之后，这是不合法的 HTML，React 会报 hydration 错误，已移到 `<body>` 里（`ThirdPartyScripts`）。

## 3. 哪些 Next.js 功能不能用 / 没有意义

### 3.1 不能用（ESLint 已禁止）

| 功能 | 原因 | 替代 |
| --- | --- | --- |
| `next/link` 的 `<Link>` | 客户端跳转（SPA） | `@/components/Link` |
| `<Link prefetch>` 预加载 | 依赖 next/link | 可选：浏览器 Speculation Rules（见第 5 节） |
| `useRouter()` 的 `push` / `replace` / `back` / `forward` / `refresh` / `prefetch` | 客户端路由 | `navigate()`、`history.back()`、`location.reload()` |
| `next/form` 的 `<Form>` | 提交后客户端跳转 | 普通 `<form action="/s/…" method="get">` 或 `navigate()` |

### 3.2 能用，但效果变了，不建议依赖

| 功能 | 变化 | 建议 |
| --- | --- | --- |
| **Server Actions**（`'use server'` 表单提交） | 提交本身可以用；但它提交后的 `redirect()`、`revalidatePath()` 刷新页面是走客户端路由的，会变成 SPA 式更新 | 表单统一用 BFF 接口（`apis/` + `app/api/bff/`），成功后 `navigate()`。项目里目前就是这样 |
| **Layout 保持状态** | 跳转后 layout 重新加载，页头里的状态（迷你购物车展开、输入框内容）不会保留 | 需要跨页保留的状态存 cookie / localStorage / 服务端 |
| **SWR 等客户端缓存** | 每次整页加载后内存缓存清空，跨页面不共享 | 接受每页重新请求；必要时用 localStorage 持久化 |
| `loading.tsx` | 主要用于客户端跳转时的即时加载态；整页加载时浏览器自己显示加载进度，作用变小 | 可以不写；页面内局部加载用 `<Suspense>` |
| `template.tsx` | 用来在客户端跳转时重新挂载组件；整页加载本来就全部重新挂载 | 不需要 |
| 客户端路由缓存（`staleTimes`）、`router.refresh()` | 不存在客户端跳转，没有意义 | — |
| 跳转时滚动位置管理 | 交给浏览器（浏览器自带前进后退恢复滚动位置） | — |

### 3.3 不能用的路由能力

| 功能 | 原因 |
| --- | --- |
| **拦截路由**（Intercepting Routes，`(.)photo` 这类，用于"列表里点商品弹窗显示详情、刷新后变整页"） | 只在客户端跳转时生效；整页加载时永远显示整页 |
| **并行路由**（Parallel Routes，`@modal`、`@sidebar` 插槽）的"跳转时保留其他插槽"效果 | 依赖客户端跳转；整页加载时全部重新渲染。只做静态布局分区仍可用，但没必要 |

需要弹窗详情这类交互，用普通的客户端组件（弹窗 + BFF 接口）实现。

### 3.4 完全不受影响

| 功能 | 说明 |
| --- | --- |
| SSR / ISR / SSG、`revalidate`、`/api/revalidate` | 每次整页请求都由服务端渲染，和现在一样 |
| Metadata（`generateMetadata`、title、canonical） | 每页都输出在 HTML 里，SEO 不受影响（甚至更直接） |
| proxy、统一路由表、CDN 缓存时间 | 不变 |
| Route Handlers（`app/api/**`、BFF） | 不变 |
| Client Components（`'use client'`）、`useState`、`useEffect`、SWR 在单页内 | 不变 |
| `usePathname`、`useSearchParams`、`useParams` | 可以读，正常使用 |
| `redirect()`、`notFound()`（在页面服务端渲染时调用） | 服务端直接返回 307 / 404，不受影响 |
| `next/script`、`next/image`、`next/font` | 不变；`next/script` 的 `afterInteractive` 每页加载执行一次 |
| 布局组 `(main)` / `(checkout)`、`error.tsx`、`not-found.tsx` | 不变 |

## 4. 代价

| 代价 | 程度 | 缓解 |
| --- | --- | --- |
| 每次跳转重新下载 HTML | 小：HTML 被 CDN 缓存（5 分钟 / 30 分钟），就近返回 | CDN 命中率 |
| 每次跳转重新加载 JS | 小：`/_next/static` 文件名带 hash、缓存 1 年，第二页起直接读浏览器缓存 | — |
| 每次跳转 React 重新 hydrate（执行一次页面 JS） | 中：M 端低端机更明显 | 控制客户端组件数量和体积；纯展示的部分保持 Server Component（不发 JS） |
| 没有"秒切"的跳转体验 | 和现在 Laravel 一样 | 第 5 节预加载 |

额外好处：

- 浏览器前进后退可以用 bfcache（往返缓存），回到上一页是瞬间的。
- 不再有 `?_rsc=` 请求，CDN 缓存更简单（`_rsc` 仍保留在缓存键白名单里，以防万一）。
- 所有统计、广告脚本按传统多页站的方式工作，和现有 GTM 配置兼容，不需要改成"虚拟页面浏览"。

## 5. 可选：预加载下一页

想要接近 SPA 的跳转速度，可以用浏览器的 Speculation Rules：鼠标悬停或手指按下链接时，提前加载下一页（Chrome、Edge、安卓 Chrome 支持，其他浏览器忽略）：

```html
<script type="speculationrules">
{ "prefetch": [{ "where": { "href_matches": "/*" }, "eagerness": "moderate" }] }
</script>
```

注意：预加载会产生额外的页面请求，GTM 不会因为预加载而统计 page_view（预加载的页面不执行脚本，直到真正打开）；但服务端和 CDN 会多一些请求。上线后按需开启。

## 6. 以后想改回 SPA 怎么办

只需要：`src/components/Link.tsx` 改成 `export { default as Link } from 'next/link'`；`navigate()` 改成 `router.push`；去掉 ESLint 里的禁止规则；GTM 改用"历史记录变化"触发器统计 page_view。页面和组件代码不用动。
