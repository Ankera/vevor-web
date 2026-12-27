# 缓存（完整说明）

本项目所有和缓存有关的内容都在这里：有哪几层缓存、Next.js 的缓存种类和我们用哪些、请求按什么顺序找缓存、多 pod 的问题和 Redis 方案、开关、刷新、排查，以及讨论过程中做过的判断和理由。

相关：`docs/cdn.md`（CloudFront 具体配置）、`docs/capacity.md`（容量评估）、`docs/build.md`（发布流程）。

---

## 1. 全景：一个请求会经过哪些缓存

```
浏览器
  │ ⓪ 浏览器缓存：/_next/static/* 的 JS、CSS、字体缓存 1 年（文件名带 hash）；HTML 不缓存（max-age=0）
  ▼
① CDN（CloudFront）            整个 HTML 响应，PC / M 分开；缓存时间 = 路由表 cdn 字段（5m / 30m / none）
  │ 没命中
  ▼
ALB → pod（app_pc 或 app_m）→ proxy.ts → rewrite 到 /pc/… 或 /m/…
  │
② Next 整页缓存               渲染好的 HTML + React 数据；时间 = 页面文件 revalidate
  │ 没命中 / 过期
  ▼
  React 渲染页面（loaders → services）
  │
  ├ ④ 请求内去重               同一次渲染里相同请求只发一次（React.cache）
  ▼
③ Next 数据缓存               fetch Java 的响应；时间 = 请求上的 next.revalidate
  │ 没命中 / 过期
  ▼
Java API

②③ 存在哪：REDIS_CACHE=on → Redis（所有 pod 共用）；off → 每个 pod 自己的内存（第 6、7 节）
浏览器里另外还有 ⑤ SWR：个人中心、库存等 CSR 数据，整页跳转后清空
```

| 层 | 谁控制时间 | 怎么刷新 |
| --- | --- | --- |
| ⓪ 浏览器 | 静态资源 1 年；HTML `max-age=0` | 不需要（新版本是新文件名；HTML 每次都问 CDN） |
| ① CDN | `src/config/routes.ts` 的 `cdn` | CloudFront 失效（invalidation） |
| ② 整页 | 页面文件 `revalidate` / `dynamic` | `/api/revalidate`（按 tag 或路径） |
| ③ 数据 | `services` 里 `next: { revalidate, tags }` | `/api/revalidate`（按 tag） |
| ④ 请求内 | 一次请求 | 不需要 |
| ⑤ SWR | `hooks` 里配置 | `mutate()`；整页跳转清空 |

---

## 2. Next.js 的缓存种类，我们用哪些

| 种类 | 作用 | 用不用 | 理由 |
| --- | --- | --- | --- |
| **整页缓存**（Full Route Cache，缓存处理器里叫 `APP_PAGE`） | ISR / SSG 页面渲染一次后缓存 HTML，后面的请求直接返回 | ✅ **用** | 首页、分类、商品详情这类所有人看到都一样的页面，不需要每次渲染；这是扛流量的主力之一 |
| **数据缓存**（Data Cache，`FETCH`） | 服务端 `fetch` 的响应缓存，跨请求、跨页面复用 | ✅ **用** | 同一个商品接口被详情页、首页、sitemap 多处调用，缓存后 Java 只被调一次；页面缓存按版本隔离，发版后页面要重新渲染，数据缓存不分版本，Java 不会被打爆 |
| **请求内去重**（Request Memoization / `React.cache()`） | 一次渲染里相同请求只执行一次 | ✅ **用** | `generateMetadata` 和页面都要商品数据，用 `loaders` 里的 `cache()` 合并成一次 |
| **客户端路由缓存**（Router Cache） | `<Link>` 跳转时浏览器缓存页面数据 | ❌ 不存在 | 我们是多页站（每次整页加载，GTM / vcr 每页执行），不用 `next/link`（`docs/mpa.md`） |
| **`'use cache'`**（Next 16 新缓存方式，`cacheComponents` + `cacheHandlers`） | 给函数 / 组件单独标记缓存 | ❌ 暂不用 | 需要开启 `cacheComponents`，会改变页面渲染模型（部分预渲染），与现在的 ISR + 路由表 CDN 方案重叠；现有能力已经够用。以后要用时另外配置 `cacheHandlers` 指向 Redis |
| **图片优化缓存**（`IMAGE`） | `next/image` 压缩裁剪后的图片 | ❌ 关闭 | 在 pod 里做图片处理吃 CPU，多 pod 还各算一份；图片交给图片 CDN（`images.unoptimized: true`） |
| **ISR 的 stale-while-revalidate** | 过期后先返回旧页面，后台重新生成 | ✅ 自动 | 用户永远不用等渲染；配合 CDN 的 `stale-while-revalidate=60` |
| **按需刷新**（`revalidateTag` / `revalidatePath`） | 数据变了立即让相关缓存失效 | ✅ **用** | Java 改价、下架后调 `/api/revalidate` |

### 每个页面用到的缓存

| 页面 | ① CDN | ② 整页 | ③ 数据 | 说明 |
| --- | --- | --- | --- | --- |
| 首页 `/` | 5m | ISR 300s | 分类树 3600s、商品列表 300s | 运营位要较快生效 |
| 全部分类 `/category` | 30m | ISR 3600s | 3600s | 很少变 |
| 分类列表 `…-c_10321` | 5m | ISR 600s，首次访问生成 | 600s，tag `category:<id>` | |
| 商品详情 `…-p_0109…` | 5m | ISR 300s，首次访问生成 | 300s，tag `goods:<id>` | 库存**不缓存**，浏览器里实时请求 |
| 搜索 `/s/*` | 5m | ❌ SSR | ❌ `no-store` | 关键词无限，缓存意义小；CDN 挡热词 |
| 登录、注册 | 30m | SSG（构建时生成） | — | |
| 个人中心 `/account` | 30m | SSG 骨架 | ❌ 用户数据走 CSR，`authHttp` 不缓存 | HTML 里没有用户信息所以能缓存 |
| `/me` | none | ❌ SSR（读 cookie） | ❌ | HTML 里有用户信息 |
| 购物车、结算 | none | SSG 骨架 | ❌ | 交易页不走 CDN |
| BFF 接口 `/api/bff/*` | 不缓存 | — | ❌ | 都是个人或实时数据 |

### 查询参数（`?` 后面）

整页缓存只按**路径**存，不带查询参数；CDN 只按**白名单**参数缓存；proxy 会去掉路由表 `query` 白名单以外的参数（`utm_*`、`gclid` 等追踪参数永远去掉），防止广告链接把缓存拆碎、让页面变动态。详见 `docs/next_cache.md` 第 15 节。

### 什么情况不会进缓存（容易踩坑）

- 页面里读了 `cookies()`、`headers()`，或者调用的 services 里用了 `authHttp` → 整页变 SSR，**不进整页缓存**。用户相关的数据一律走 CSR（`apis` + `hooks`）。
- `fetch` 带 `cache: 'no-store'`，或请求带了 Authorization → 不进数据缓存。
- `pnpm dev` 开发模式 → 什么都不缓存，每次渲染。
- 页面渲染出错（500）→ 不缓存（Next 会改成 `no-store`），不会把错误页缓存起来。

---

## 3. 每种缓存在代码里怎么写

**② 整页缓存**：页面文件

```tsx
export const revalidate = 300                                  // ISR：300 秒
export function generateStaticParams() { return [] }          // 构建时不生成，首次访问时生成
export const dynamic = 'force-static'                         // SSG
export const dynamic = 'force-dynamic'                        // SSR：不缓存
```

PC、M 两个页面文件里的 `revalidate` / `dynamic` 必须一样，`pnpm check:routes` 会检查。

**③ 数据缓存**：`src/services/*.ts`

```ts
http.get(`/goods/${id}`, { next: { revalidate: 300, tags: [`goods:${id}`] } })   // 缓存 300 秒，打 tag
http.get(`/goods/${id}/stock`, { cache: 'no-store' })                             // 不缓存
authHttp.get('/user/profile')                                                     // 带登录态，默认不缓存
```

tag 命名约定：`goods:<id>`、`goods:list`、`category:<id>`、`category:list`。新增业务按"类型:id"命名，并告诉 Java 团队，他们刷新时要用。

**④ 请求内去重**：`src/loaders/*.ts`

```ts
const load = cache(async (id: string) => getGoods(id))   // generateMetadata 和 Page 共用一次
```

**① CDN**：`src/config/routes.ts`

```ts
goods: { cdn: '5m', … }     // → Cache-Control: public, max-age=0, s-maxage=300, stale-while-revalidate=60, stale-if-error=86400
me:    { cdn: 'none', … }   // → Cache-Control: private, no-cache, no-store …
```

---

## 4. 请求按什么顺序找缓存

**从外到内：先 CDN，再 pod 里的 Next 缓存，最后才渲染。**

```
用户请求 /diesel-heater-c_10321/xxx-p_0109…（手机）
   │
① CloudFront（缓存键：域名 + x-header-platform + URL）
   │  命中且没过期（cdn: '5m'）→ 直接返回，请求到不了 pod        ← 绝大部分请求在这里结束
   │  没命中 / 过期
   ▼
   ALB → app_m 的某一个 pod → proxy.ts → rewrite 到 /m/goods/10321/0109…
   │
② 整页缓存（REDIS_CACHE=on 时在 Redis；off 时在这个 pod 的内存）
   │  命中且没过期 → 返回缓存的 HTML                                 响应头 x-nextjs-cache: HIT
   │  命中但过期   → 先返回旧 HTML，后台重新渲染、更新缓存           x-nextjs-cache: STALE
   │  没有 / tag 已失效 → 渲染                                        x-nextjs-cache: MISS
   ▼
   渲染：loaders → services → http.get
   │
③ 数据缓存：命中就不请求 Java；没有才请求 Java，并写回缓存
   │
   ▼
   生成 HTML → 写入② → 返回给 CloudFront → 按 s-maxage 缓存 → 返回用户
```

| 情况 | 会怎样 |
| --- | --- |
| **没有 CDN**（本地、CDN 未接入、绕过 CDN） | 少了①，每个请求都到 pod；②③ 照常生效，ISR 页面不会每次渲染。只是流量全压在 pod 上 |
| SSG 页面 | 构建时生成；接入自定义缓存处理器后，每个版本第一次被访问时写入缓存，之后都命中 |
| 首次访问生成的 ISR 页面（商品、分类） | 第一次访问渲染并写缓存；用 Redis 时所有 pod 共用这一份 |
| SSR 页面（搜索、`/me`） | 跳过②，每次到 pod 都渲染 |

Next 默认（不配置缓存处理器）时，② 存在 `.next/server/app/…html/.rsc/.meta`，③ 存在 `.next/cache/fetch-cache/`，再加最多 50MB 内存。本项目生产环境已改为自定义缓存处理器（第 7 节）。

---

## 5. 两层缓存叠加：数据最多旧多久

① CDN 和 ②③ Next 缓存各自独立过期，**最坏情况用户看到的数据旧"CDN 时间 + 页面 revalidate"**。

例：商品页 CDN 5 分钟、页面 300 秒。CDN 恰好在页面缓存快过期时回源，拿到的是快 5 分钟前的页面，又在 CDN 上缓存 5 分钟 → 用户最多看到约 10 分钟前的价格。

要更快：调短其中一层，或者数据变更时主动刷新（第 9 节）。

**为什么 HTML 的 `max-age=0`**：浏览器不缓存 HTML，每次都问 CDN。这样发版、改价后用户刷新就能拿到 CDN 上的新内容；HTML 很小，CDN 就近返回，代价很低。

---

## 6. 多 pod 的问题

如果②③ 存在每个 pod 自己的内存 / 磁盘里（Next 默认，或 `REDIS_CACHE=off`），10 个 pod 就是 10 份互不相关的缓存：

| 问题 | 原因 | 后果 |
| --- | --- | --- |
| 同一商品不同 pod 返回的版本不同 | 每个 pod 在不同时间渲染、各自过期 | 用户刷新两次价格不一样（CDN 缓存期内不明显，回源时明显） |
| `/api/revalidate` 只在一个 pod 生效 | 请求只落到一个 pod；Next 记录"哪个 tag 失效"的表在进程内存里（已在 Next 16 源码确认） | 改价后其他 pod 继续返回旧页面，直到各自过期 |
| Java 压力按 pod 数放大 | 每个 pod 都要自己生成一遍缓存 | 扩到 30 个 pod，同一商品最多被请求 30 次 |
| pod 重启、发版后缓存清零 | 缓存在容器里 | 发布后回源量、Java 压力升高 |

PC / M 拆成两组 pod 不会让问题变复杂（app_pc 只缓存 `/pc/…`，app_m 只缓存 `/m/…`，本来就不重叠），问题出在**同一组里有多个 pod**。

---

## 7. Redis 共享缓存（`cache-handler.mjs`）

```
              ┌─ app_pc pod 1 ─┐
              ├─ app_pc pod 2 ─┤
CloudFront ──▶│      …         ├──▶  ElastiCache Redis：唯一一份 ②③ + tag 失效记录
   ALB        ├─ app_m pod 1 ──┤
              └─ app_m pod N ──┘
```

| 文件 | 作用 |
| --- | --- |
| `next.config.ts` | 生产构建 / 运行时：`cacheHandler` 指向 `cache-handler.mjs`，`cacheMaxMemorySize: 0`（关闭每个 pod 的内存缓存，避免不一致）；`pnpm dev` 不启用 |
| `cache-handler.mjs` | 入口：读开关、连接 Redis、兜底到内存、JSON 日志 |
| `cache-handler/core.mjs` | 核心：序列化 + gzip、key 规则、保留时间、tag 失效、超时兜底、开关解析（单测 `tests/cache-handler.test.mjs`，模拟两个 pod） |

### 7.1 Redis 里存了什么

```
vevor-web:page:<GIT_SHA>:<页面路径>    整页缓存。按版本隔离：新版本不会读到旧版本渲染的页面（HTML 结构可能变了）
vevor-web:fetch:<请求 hash>             数据缓存。不分版本：发版后 Java 数据还在，新 pod 不冷启动
vevor-web:tags                         哈希表：tag → { stale, expired } 失效时间
```

每条缓存：JSON（Buffer、Map 转成可序列化格式）→ gzip。

### 7.2 这么大怎么放得下

不是把整站一次性放进去：

1. **按需生成**：商品页不在构建时生成，只有被访问的才有缓存。10 万商品里常被访问的通常是一小部分。
2. **压缩**：HTML 一般压到 1/4～1/5。
3. **自动过期**：保留时间 = `revalidate` × 24（至少 1 小时，最长 7 天）；有 `expire` 用 `expire`。为什么比 revalidate 长：过期后的缓存还会被"先返回旧的、后台更新"用到，太早删掉就会让用户等渲染。
4. **内存满了淘汰冷数据**：Redis 参数 `maxmemory-policy allkeys-lru`，被淘汰的页面下次访问重新生成，不影响正确性。
5. **前面有 CDN**：到 Redis 的只是回源请求。

容量估算：`常访问的页面数 × 2 端 × 压缩后单页大小 + 接口数据`。例如 3 万活跃商品 × 2 × 20KB ≈ 1.2GB，加上其他，选 4–8GB 节点。上线后看 `used_memory`、`evicted_keys` 调整。

### 7.3 tag 失效为什么要存在 Redis

用了自定义缓存处理器后，Next 只把 `revalidateTag` 交给处理器，**不会通知其他 pod**（Next 16 源码确认）。所以：

- `revalidateTag` → 写 Redis 的 `tags` 哈希：`expired = 现在`（立即失效）或 `stale = 现在`（先返回旧的、后台更新）。
- 每个 pod 每次读缓存时，检查这条缓存的 tag 有没有在它生成之后失效：`expired` → 当作没缓存，重新生成；`stale` → 返回旧的并让 Next 后台更新。

这样 `/api/revalidate` 落到任意一个 pod，所有 pod 都生效。

### 7.4 Redis 出问题时

| 情况 | 行为 |
| --- | --- |
| 读写超过 300ms（`CACHE_TIMEOUT_MS`） | 放弃这次：读当作没缓存（直接渲染），写忽略 |
| 连不上 | 当作没缓存；后台自动重连（最长间隔 5 秒）；断线期间请求立即失败走兜底，不排队 |
| 错误日志 | `cache.fail`，每分钟最多一条，避免刷屏 |

网站不会因为 Redis 挂掉而不可用，只是变慢、Java 压力变大（相当于临时没有②③）。

### 7.5 建 Redis

ElastiCache Redis（或 Valkey），与 EKS 同 VPC，多可用区，安全组只放行 EKS 节点；参数组 `maxmemory-policy allkeys-lru`；us-east-1、eu-central-1 各一个；开启 TLS 时 `REDIS_URL` 用 `rediss://`。

---

## 8. 开关 `REDIS_CACHE`

| `REDIS_CACHE` | `REDIS_URL` | ②③ 存在哪 | 适用 |
| --- | --- | --- | --- |
| `on` | 已配置 | **Redis**，所有 pod 共用 | 多 pod 线上（推荐） |
| `on` | 没配置 | 每个 pod 内存，启动日志警告 | 配置漏了 |
| `off` / 不设置（默认） | 任意 | 每个 pod 内存（LRU，`CACHE_MEMORY_ENTRIES` 默认 1000 条），不加载 redis 包、不连接 | 本地、单 pod、Redis 维护 |

- **运行时开关**：在 `cache-handler.mjs` 里读取，改 ConfigMap 重启 pod 就生效，不用重新构建。没放在 `next.config.ts` 里判断，是因为 standalone 构建会把 next.config 固化进产物，那样切换就要重新构建。
- 开发模式（`pnpm dev`）不受影响，始终是 Next 默认行为。
- 线上配置 `deploy/k8s/overlays/<env>/configmap.env`（test 默认 off，pre / prod on）：`REDIS_CACHE: "on"`、`REDIS_URL: "redis://…"`。
- 临时关闭：

  ```bash
  kubectl -n vevor-web patch configmap vevor-web-config -p '{"data":{"REDIS_CACHE":"off"}}'
  kubectl -n vevor-web rollout restart deploy/vevor-web-pc deploy/vevor-web-m
  ```

  关闭期间回到第 6 节的问题，只建议短时间使用。
- 确认当前模式：`curl https://www.vevor.com/api/health` → `"cache":"redis"`（或 `memory` / `next-default`）；日志里搜 `cache.mode`。

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `REDIS_CACHE` | off | 开关 |
| `REDIS_URL` | — | Redis 地址 |
| `CACHE_PREFIX` | `vevor-web` | 多环境共用一个 Redis 时区分 |
| `CACHE_TIMEOUT_MS` | 300 | 单次读写超时 |
| `CACHE_MEMORY_ENTRIES` | 1000 | 内存模式最多条数 |
| `GIT_SHA` | — | 页面缓存按版本隔离（CI 传入） |

开关是"计划内"关闭；Redis 意外故障时的自动兜底见 7.4。

---

## 9. 刷新缓存

| 场景 | 做法 |
| --- | --- |
| 日常 | 等自然过期（5 分钟 / 30 分钟） |
| 发版 | **什么都不用做**：静态资源是新文件名；页面缓存按版本隔离会自动重新生成；CDN 上的旧 HTML 几分钟内过期，`deploymentId` 让还停在旧页面的用户下次跳转时刷新 |
| 改价、下架、运营发布 | Java 调 `/api/revalidate` 刷②③ |
| 必须立刻生效（价格错误、违规内容） | **先**刷 Next（`/api/revalidate`），**再**失效 CloudFront（反过来 CDN 回源可能又拿到旧缓存） |

```bash
# ②③ Next 缓存
curl -X POST https://www.vevor.com/api/revalidate \
  -H "content-type: application/json" -H "x-revalidate-secret: $REVALIDATE_SECRET" \
  -d '{"tags":["goods:010918716540"]}'            # 加 "mode":"stale" 则先返回旧的、后台更新

# ① CloudFront
aws cloudfront create-invalidation --distribution-id <ID> --paths "/*-c_*/*-p_010918716540"
```

| 场景 | Next tag | CloudFront 路径 |
| --- | --- | --- |
| 商品改价 / 下架 | `goods:<id>` | `/*-c_*/*-p_<id>` |
| 分类调整 | `category:<id>` | `/*-c_<id>`、`/*-c_<id>/*` |
| 首页运营位 | `goods:list` 或 `{"paths":["/"]}` | `/` |
| 分类树 | `category:list` | `/category`、`/` |

注意：

- `/api/revalidate` 只刷 Next 缓存，不刷 CDN。
- CloudFront 失效不区分 PC / M，一次两端都清。不要日常执行 `/*` 全量失效。
- **404 也会被缓存**：URL 不符合任何路由规则时缓存 1 分钟；符合规则但数据不存在（商品 id 不存在）按该路由的时间缓存。新商品上架时一并失效该 URL。

---

## 10. 验证与排查

```bash
# CDN 是否命中
curl -sI https://www.vevor.com/login | grep -iE "cache-control|x-cache|age"
# cache-control: public, max-age=0, s-maxage=1800, …   x-cache: Hit from cloudfront

# Next 整页缓存是否命中（直接访问 pod，绕过 CDN）
kubectl -n vevor-web port-forward pod/<pod1> 3001:3000 &
kubectl -n vevor-web port-forward pod/<pod2> 3002:3000 &
curl -sI -H "x-header-platform: m" localhost:3001/diesel-heater-c_10321/xxx-p_010918716540 | grep -i x-nextjs-cache   # MISS
curl -sI -H "x-header-platform: m" localhost:3002/diesel-heater-c_10321/xxx-p_010918716540 | grep -i x-nextjs-cache   # HIT（另一个 pod 生成的）

# Redis 里的数据
redis-cli -u $REDIS_URL --scan --pattern 'vevor-web:page:*' | head
redis-cli -u $REDIS_URL hgetall vevor-web:tags
redis-cli -u $REDIS_URL info memory | grep -E "used_memory_human|evicted"
```

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| ISR 页面每次都在渲染（`x-nextjs-cache` 没有 HIT） | 页面用了 `cookies()` / `headers()` / `authHttp`，变成了 SSR | 用户相关数据改 CSR |
| 刷新几次内容不一样 | 多 pod 各自缓存（`REDIS_CACHE` 不是 on） | 开启 Redis |
| `/api/revalidate` 后部分用户还是旧的 | CDN 缓存未过期；或没开 Redis | 等 s-maxage 过期 / 失效 CloudFront；开启 Redis |
| 发版后 Java 压力突增 | 页面缓存按版本隔离，全部重新生成 | 正常现象，数据缓存跨版本可用，压力有限；CDN 挡住大部分 |
| Redis 内存持续满、`evicted_keys` 很高 | 容量不够 | 扩节点或缩短保留时间 |
| 手机看到 PC 页 | CDN 缓存键没带 `x-header-platform` | `docs/cdn.md` |
| 页面跳转后显示乱码文本 | CDN 缓存键白名单没有 `_rsc` | `docs/cdn.md`（多页站正常不会出现） |

---

## 11. 讨论过程中的判断（为什么这样设计）

按时间顺序记录做过的决定和理由，方便以后回顾。

1. **CDN 按路由配置时间**（第 19 轮）：每个路由在路由表最前面写 `cdn`，proxy 输出 `s-maxage`。理由：缓存策略和路由放在一起，一眼看到；已从 Next 16 源码确认 proxy 设置的 `Cache-Control` 不会被页面覆盖。HTML `max-age=0`，浏览器不缓存，发版改价后刷新即可见。
2. **CDN 缓存键用 `x-header-platform`，不用 User-Agent**：UA 写法成千上万，放进缓存键几乎每次都不命中；CloudFront Function 把它折算成 pc / m 两个值。
3. **`x-header-bot` 不进缓存键、不用来渲染不同内容**：爬虫和用户必须看到同一页面，否则会被搜索引擎判定为伪装。
4. **多页站**（第 21 轮）：不用 `next/link`，所以没有客户端路由缓存；CDN 缓存键里 `_rsc` 只是以防万一。
5. **用户数据走 CSR**：个人中心、购物车只缓存骨架，数据浏览器里请求，否则整页变 SSR，失去整页缓存和 CDN 缓存。
6. **库存不缓存**：实时数据，用 CSR 单独请求，页面本身照样缓存。
7. **发现多 pod 缓存问题**（第 30 轮）：默认每个 pod 一份缓存；在 Next 16 源码里确认 tag 失效记录是进程内存，`revalidateTag` 只影响一个 pod。
8. **自己写缓存处理器，而不是直接用社区库**（第 31 轮）：社区库对 Next 16 的 `revalidateTag(tag, profile)` 新签名支持情况不确定；需要的功能不多（存取 + tag 失效 + 兜底），自己写可控、可测试。
9. **页面缓存按版本隔离、数据缓存不分版本**：新版本 HTML 结构可能变了，不能读旧版本的页面；但 Java 数据和版本无关，跨版本复用能避免每次发版都打满 Java。
10. **关闭 pod 内存缓存（`cacheMaxMemorySize: 0`）**：否则每个 pod 先读自己的内存，又会出现不一致。代价是每次读缓存都要访问 Redis（同 VPC 内约 1ms，可接受）。
11. **Redis 故障兜底而不是报错**：缓存是性能优化，不能成为可用性的单点。
12. **开关放在运行时**（第 32 轮）：standalone 会固化 next.config，所以在缓存处理器里读 `REDIS_CACHE`，切换只需重启 pod。
13. **暂不用 `'use cache'`**：会改变渲染模型，与现有 ISR + 路由表 CDN 方案重叠，现阶段收益不大。
