# CDN（CloudFront）接入说明

本文是 CDN 的完整配置手册：CloudFront 怎么配、每个路由缓存多久、请求头怎么约定、缓存怎么刷新、怎么验证和排查。可以直接转给负责 CDN 的同事。

相关文档：`docs/alb.md`（ALB 与请求头方案）、`docs/build.md`（上线流程）、`docs/pod.md`（多 pod 部署）。

---

## 1. 整体结构

```
                                用户（vevor.com / vevor.ca / vevor.de …）
                                              │
                                              ▼
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ CloudFront 分发                                                                        │
│                                                                                      │
│  ① WAF（托管规则、Bot Control、限流）                                                   │
│  ② CloudFront Function（viewer request，仅默认行为）                                    │
│       写入 x-header-platform: pc | m、x-header-bot: true                               │
│  ③ 按路径选择行为（Behavior）                                                            │
│                                                                                      │
│   路径               源站     缓存策略                         说明                       │
│   /_next/static/*   S3      1 年                           JS / CSS / 字体，文件名带 hash │
│   /api/*            ALB     不缓存                          BFF 接口、revalidate、health │
│   /* （默认）         ALB     按源站 s-maxage（每个路由不同）     页面                       │
└──────────────────────────────────────┬───────────────────────────┬───────────────────┘
                                       │                           │
                                       ▼                           ▼
                                 S3 vevor-web-assets          ALB → vevor-web pods
```

**一句话**：静态资源永久缓存；接口不缓存；页面的缓存时间由项目决定（`src/config/routes.ts` 每个路由的 `cdn` 字段），CloudFront 只负责"听源站的"。

---

## 2. 每个路由的缓存时间

### 2.1 在哪里配

`src/config/routes.ts`，每个路由最前面的 `cdn` 字段（必填）：

```ts
//            CDN 缓存
home:       { cdn: '5m',   pattern: '/',          platforms: ['pc', 'm'] },
login:      { cdn: '30m',  pattern: '/login',     platforms: ['pc', 'm'] },
register:   { cdn: '30m',  pattern: '/register',  platforms: ['pc', 'm'] },
categories: { cdn: '30m',  pattern: '/category',  platforms: ['pc', 'm'] },
account:    { cdn: '30m',  pattern: '/account',   platforms: ['pc', 'm'] },
search:     { cdn: '5m',   pattern: '/s/:keyword', ... },
category:   { cdn: '5m',   pattern: '/:slug-c_:id(\\d+)', ... },
goods:      { cdn: '5m',   pattern: '/:catSlug-c_:catId(\\d+)/:slug-p_:id(\\d+)', ... },
compare:    { cdn: '30m',  pattern: '/compare',   platforms: ['pc'] },
me:         { cdn: 'none', pattern: '/me',        platforms: ['m'] },
```

| 写法 | 含义 |
| --- | --- |
| `'30m'` | 30 分钟 |
| `'5m'` | 5 分钟 |
| `'1h'` | 1 小时 |
| `'90s'` | 90 秒 |
| `'none'` | 不缓存（HTML 因人而异的页面） |

`pnpm check:routes` 会打印全部路由的缓存时间并校验写法。

### 2.2 当前配置与原因

| 路由 | CDN | 原因 |
| --- | --- | --- |
| 首页 `/` | 5m | 运营频繁调整 |
| 商品详情、分类、搜索 | 5m | 价格、库存、上下架变化快 |
| 登录、注册、全部分类、对比 | 30m | 内容几乎不变 |
| 个人中心 `/account` | 30m | HTML 只是骨架，所有人一样；用户数据在浏览器里另外请求（CSR），不在 HTML 里 |
| 我的 `/me` | none | 服务端读登录态，HTML 里有用户信息 |
| 路由表外的 URL（404） | 1m | 固定值（`CDN_NOT_FOUND_TTL`），避免新上线的页面被旧 404 挡住 |

**怎么决定一个新路由用多久**：

```
HTML 里有当前用户的信息吗？──是──▶ 'none'（或者改成 CSR，HTML 只放骨架，就可以缓存）
          │否
          ▼
内容多久变一次、变了多久内必须让用户看到？
   价格 / 库存 / 运营位 ──▶ '5m'
   基本不变             ──▶ '30m' 或 '1h'
```

### 2.3 生成的响应头

proxy 根据 `cdn` 输出（`src/lib/router/cdn.ts`）：

```
cdn: '30m'
Cache-Control: public, max-age=0, s-maxage=1800, stale-while-revalidate=60, stale-if-error=86400

cdn: 'none'
Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate
```

| 指令 | 作用 |
| --- | --- |
| `public` | 允许 CDN 缓存 |
| `max-age=0` | 浏览器不缓存 HTML，每次都问 CDN；发版、改价后用户能尽快看到 |
| `s-maxage=1800` | **CDN 缓存时间**，就是路由表里配的值 |
| `stale-while-revalidate=60` | 过期后 60 秒内，CDN 先返回旧页面，同时后台回源更新，用户不用等 |
| `stale-if-error=86400` | 源站出错（5xx、超时）时，CDN 可以返回 1 天内的旧页面，不至于整站挂掉 |

只对 GET / HEAD 设置。Next.js 发现响应里已经有 `Cache-Control` 就不会再覆盖（已在 Next 16 源码确认）；页面渲染出错（500）时 Next 会改成 `no-store`，错误页不会被缓存；`pnpm dev` 开发模式一律 `no-store`。

### 2.4 两层缓存

```
用户 ──▶ ① CloudFront 缓存 ──过期──▶ ② pod 上的 Next 缓存 ──过期──▶ Java
          时间：路由表 cdn           时间：页面文件的 revalidate
          （5m / 30m）               （首页 300 秒、商品 300 秒…）
```

| | ① CDN 缓存 | ② Next 服务端缓存 |
| --- | --- | --- |
| 在哪 | CloudFront 边缘节点 | Redis（多 pod 共享）/ pod 本地 |
| 配置 | `src/config/routes.ts` 的 `cdn` | `app/{pc,m}/**/page.tsx` 的 `revalidate` |
| 作用 | 挡住绝大部分流量，用户就近拿到页面 | CDN 回源时不必每次都调 Java |
| 刷新 | CloudFront 失效（invalidation） | `POST /api/revalidate` |

两层独立过期，**最坏情况下用户看到的数据会旧"CDN 时间 + revalidate 时间"**。例如商品页：CDN 刚好在 Next 缓存快过期时回源，拿到的是 5 分钟前的数据，又在 CDN 上缓存 5 分钟，用户最多看到 10 分钟前的价格。需要更快时调短其中一层，或者用第 5 节的主动刷新。

---

## 3. CloudFront 配置（逐项）

### 3.1 源站（Origins）

| 源站 | 地址 | 设置 |
| --- | --- | --- |
| S3 | `vevor-web-assets.s3.<region>.amazonaws.com` | 使用 OAC（Origin Access Control）；S3 桶关闭公开访问，桶策略只允许这个分发读取 |
| ALB | `kubectl -n vevor-web get ingress` 里的 ADDRESS | 协议 HTTPS only；源站超时 30 秒；Keep-alive 60 秒；可加自定义头 `x-origin-verify: <随机串>`（ALB 规则只放行带这个头的请求） |

### 3.2 行为（Behaviors）

按顺序：

| 优先级 | 路径 | 源站 | 缓存策略 | 源站请求策略 | Function | 其他 |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | `/_next/static/*` | S3 | `CachingOptimized`（托管） | 无 | 无 | 压缩开启；只允许 GET、HEAD |
| 1 | `/api/*` | ALB | `CachingDisabled`（托管） | `AllViewer`（托管，转发全部头、cookie、query） | viewer request：platform 函数（让 BFF 请求也按端进 app_pc / app_m，见 `docs/split.md`） | 允许全部方法（POST 等） |
| 默认 | `*` | ALB | 自定义 `vevor-web-pages`（见 3.3） | 自定义 `vevor-web-pages-origin`（见 3.4） | viewer request：platform 函数 | 允许全部方法（Server Actions 是 POST）；压缩开启 |

`robots.txt`、`sitemap.xml`、`favicon.ico` 走默认行为即可（源站会返回合适的缓存头）。

### 3.3 页面缓存策略 `vevor-web-pages`（最关键）

| 设置 | 值 | 为什么 |
| --- | --- | --- |
| **Minimum TTL** | **0** | 大于 0 的话，`'none'` 的个性化页面也会被强制缓存 |
| **Default TTL** | **0** | 源站没给缓存头的响应不缓存（宁可不缓存，不要错缓存） |
| **Maximum TTL** | **86400** | 必须 ≥ 路由表里最长的时间，否则 30 分钟会被截短 |
| 缓存键 Headers | `x-header-platform` | PC / M 分开缓存；只有两个值，命中率高 |
| 缓存键 Cookies | 无 | 登录 cookie 放进缓存键会让每个用户一份缓存，等于没缓存 |
| 缓存键 Query strings | 白名单：**`_rsc`** + 路由表 `query` 里出现过的参数（目前没有）。**不要**选「全部」，`utm_*`、`gclid` 会把缓存拆碎 | 见下方说明、`docs/next_cache.md` 第 15 节 |
| 压缩 | Gzip + Brotli | — |

**为什么 Query 白名单必须有 `_rsc`**（项目已改为多页站，正常不会再有 `_rsc` 请求，见 `docs/mpa.md`；保留在白名单里以防万一）：在站内用 `<Link>` 跳转时，浏览器请求的是"同一个 URL + `?_rsc=xxxx`"，拿回来的是 React 的页面数据（RSC payload），不是 HTML。`_rsc` 不在缓存键里，CDN 会把这份数据当成 HTML 返回给直接打开链接的用户，页面会显示一堆乱码文本。

**为什么不放 `User-Agent`**：UA 有成千上万种写法，放进缓存键几乎每个请求都是未命中。CloudFront Function 已经把 UA 折算成只有两个值的 `x-header-platform`。

**`x-header-bot` 不要放进缓存键**：爬虫和用户看到的必须是同一份页面（否则会被搜索引擎判定为伪装），放进去只会让缓存多一份。

### 3.4 页面源站请求策略 `vevor-web-pages-origin`

转发给源站、但**不**进缓存键的内容：

| 类型 | 值 |
| --- | --- |
| Headers | `x-header-platform`、`x-header-bot`（以及其他 `x-header-*`）、`User-Agent`、`Host`、`CloudFront-Viewer-Country`（可选） |
| Cookies | 全部（`vv_token` 登录；`/me` 这类 SSR 页面需要） |
| Query strings | 全部 |

### 3.5 CloudFront Function（viewer request）

线上已有函数写入请求头，项目约定：

| 请求头 | 取值 | 要求 |
| --- | --- | --- |
| `x-header-platform` | `pc` / `m`，默认 `pc` | 按 UA 判断，平板归 `pc`（项目不提供"切换电脑版 / 手机版"，不需要看 cookie） |
| `x-header-bot` | `true` | 爬虫才写；不是爬虫时删除该头 |

两个头都要**覆盖**客户端自己带来的同名头，防止伪造。


参考实现：`deploy/cloudfront/platform-function.js`。修改 UA 规则后执行 `pnpm check:platform`，确认 CDN 和项目判断一致。

项目里读取这些头的代码在 `src/lib/edge.ts`（新增 `x-header-*` 在这里登记）。

### 3.6 其他设置

| 设置 | 值 |
| --- | --- |
| 备用域名（CNAME） | 各站点域名：`www.vevor.com`、`www.vevor.ca`、`www.vevor.de`…；或每个站点一个分发 |
| 证书 | ACM（必须在 us-east-1），覆盖所有备用域名 |
| HTTP 版本 | HTTP/2、HTTP/3 |
| 查看器协议 | Redirect HTTP to HTTPS |
| 响应头策略 | HSTS `max-age=31536000; includeSubDomains`；可加 `x-cache` 等调试头的移除 |
| 错误页缓存（Error caching minimum TTL） | 404：10 秒；500/502/503/504：0 秒（源站恢复后立刻生效） |
| 源站 Shield（可选） | 开启，选离 ALB 最近的区域，进一步减少回源 |
| 日志 | 标准日志存 S3；关键指标开实时日志或 CloudWatch 附加指标（缓存命中率） |
| 价格等级 | 按站点覆盖的地区选择 |

---

## 4. 静态资源（`/_next/static/*`）

| 项目 | 说明 |
| --- | --- |
| 内容 | `pnpm build` 生成的 JS、CSS、字体（iconfont） |
| 文件名 | 带内容 hash，内容不变文件名不变 |
| 缓存 | `Cache-Control: public,max-age=31536000,immutable`（上传 S3 时设置） |
| 上传 | `S3_BUCKET=vevor-web-assets pnpm upload:static`，**只增不删**，必须在新 pod 接流量之前完成（`docs/build.md` 第 7 节） |
| 清理 | S3 生命周期规则 30 天后删除 |
| 失效 | **永远不需要**，新版本是新文件名 |

---

## 5. 缓存刷新

### 5.1 日常：等它自然过期

页面缓存时间只有 5 分钟 / 30 分钟，大部分变更等过期即可。**发版不需要刷 CDN**：静态资源是新文件名；页面在缓存时间内自然更新，`deploymentId` 会让还停留在旧页面的用户在下次跳转时自动刷新。

### 5.2 需要立刻生效（改价错误、紧急下架、违规内容）

两层都要刷，**先刷 Next，再刷 CDN**（反过来的话，CDN 回源可能又拿到 Next 的旧缓存）：

```bash
# 1. Next 服务端缓存
curl -X POST https://www.vevor.com/api/revalidate \
  -H "content-type: application/json" \
  -H "x-revalidate-secret: $REVALIDATE_SECRET" \
  -d '{"tags":["goods:010918716540"]}'

# 2. CloudFront（路径支持 * 通配）
aws cloudfront create-invalidation --distribution-id <ID> \
  --paths "/diesel-heater-c_10321/*-p_010918716540"
```

| 场景 | Next tag | CloudFront 路径 |
| --- | --- | --- |
| 某个商品改价 / 下架 | `goods:<id>` | `/*-c_*/*-p_<id>` |
| 某个分类调整 | `category:<id>` | `/*-c_<id>`、`/*-c_<id>/*` |
| 首页运营位 | `goods:list` 或 `{"paths":["/"]}` | `/` |
| 分类树 | `category:list` | `/category`、`/` |

注意：

- 失效是按 URL 路径，**不区分 PC / M**，一次失效两端都会清掉。
- 每月前 1000 个失效路径免费，之后按路径收费；通配符 `*` 算一个路径。
- **不要**日常执行 `/*` 全量失效：所有请求会瞬间打到源站。
- 建议由 Java 在数据变更时统一调用：先调 `/api/revalidate`，再调 CloudFront 失效接口。

### 5.3 404 的缓存

| 情况 | 缓存多久 |
| --- | --- |
| URL 不符合任何路由规则 | 1 分钟（`CDN_NOT_FOUND_TTL`） |
| 符合规则但数据不存在（如商品 id 不存在） | 按该路由的时间，例如商品页 5 分钟 |

新商品上架前如果有人访问过它的 URL（拿到 404），上架后 5 分钟内仍可能是 404。上架时一并失效该 URL（5.2）。

---

## 6. 验证

### 6.1 看缓存头

```bash
# 第一次（未命中，回源）
curl -sI https://www.vevor.com/login | grep -iE "cache-control|x-cache|age|x-platform"
# cache-control: public, max-age=0, s-maxage=1800, stale-while-revalidate=60, stale-if-error=86400
# x-cache: Miss from cloudfront
# x-platform: pc

# 再请求一次（命中）
curl -sI https://www.vevor.com/login | grep -iE "x-cache|age"
# x-cache: Hit from cloudfront
# age: 3                      ← 在 CDN 上缓存了几秒
```

### 6.2 PC / M 分开缓存

```bash
IPHONE="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148"
curl -sI https://www.vevor.com/ | grep -i x-platform                  # pc
curl -sI -A "$IPHONE" https://www.vevor.com/ | grep -i x-platform     # m（不能是 pc）
```

### 6.3 不该缓存的不缓存

```bash
curl -sI -A "$IPHONE" https://www.vevor.com/me | grep -iE "cache-control|x-cache"
# cache-control: private, no-cache, no-store …
# x-cache: Miss from cloudfront   ← 无论请求几次都是 Miss
curl -sI https://www.vevor.com/api/health | grep -i x-cache            # Miss
```

### 6.4 `_rsc` 请求

```bash
curl -s "https://www.vevor.com/login?_rsc=test" -H "rsc: 1" | head -c 100   # React 数据（不是 <!DOCTYPE html>）
curl -s "https://www.vevor.com/login" | head -c 30                           # <!DOCTYPE html>（必须是 HTML）
```

发布后的冒烟测试（`pnpm smoke`）会自动检查首页 5 分钟、登录页 30 分钟的缓存头。

### 6.5 监控指标

| 指标 | 期望 |
| --- | --- |
| 缓存命中率（Cache hit rate） | 页面行为 > 80%；静态资源 > 98% |
| 源站 5xx 率 | < 0.1% |
| 源站延迟 | 首页、商品页 P95 < 500ms |
| 回源请求数 | 发布后不应明显上升（上升说明缓存键或 TTL 配错） |

---

## 7. 常见问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 手机用户看到 PC 页面 | 缓存键没带 `x-header-platform`；或 Function 没关联到默认行为 | 3.3、3.5 |
| 页面跳转后显示一堆乱码文本 | Query 白名单没有 `_rsc` | 3.3 |
| 路由配了 30 分钟，实际缓存时间不对 | Min / Max TTL 截断了 `s-maxage` | Min 0、Max ≥ 86400 |
| `/me` 等个性化页面被缓存，看到别人的信息 | Min TTL 大于 0；或路由 `cdn` 没写 `'none'` | **立即**改 Min TTL 为 0 并全量失效该路径 |
| 缓存命中率很低 | 缓存键里有 UA、cookie 或不必要的 query | 只保留 `x-header-platform` + 必要 query |
| 改价后用户还看到旧价格 | 两层缓存都还没过期 | 5.2 两层都刷 |
| 新上架商品一直 404 | 上架前的 404 被缓存 | 失效该 URL |
| 发布后白屏、ChunkLoadError | 静态资源没上传或晚于发布 | `docs/build.md` 第 7 节 |
| 源站挂了用户还能看到页面 | `stale-if-error` 在起作用（正常） | 修源站 |
| 开发环境看到 `no-store` | `pnpm dev` 下 Next 一律不缓存（正常） | 用 `pnpm build && node .next/standalone/server.js` 验证 |

---

## 8. 上线检查清单

- [ ] 三个行为（`/_next/static/*`、`/api/*`、默认）配置正确
- [ ] 页面缓存策略：Min TTL 0、Default TTL 0、Max TTL ≥ 86400
- [ ] 缓存键：Headers 只有 `x-header-platform`；Cookies 无；Query 白名单含 `_rsc`
- [ ] CloudFront Function 关联默认行为和 `/api/*`，覆盖客户端同名头
- [ ] 源站请求策略转发 `x-header-*`、`User-Agent`、`Host`、全部 cookie
- [ ] S3 使用 OAC，桶不公开；ALB 只放行 CloudFront
- [ ] 错误页缓存：404 10 秒，5xx 0 秒
- [ ] 6.1–6.4 的验证命令全部符合预期
- [ ] 缓存命中率、5xx、回源延迟的监控告警已配置
- [ ] Java 侧已接入"先 `/api/revalidate`、再 CloudFront 失效"的刷新流程
