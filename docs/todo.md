# 待办与风险清单

上线前需要补齐或确认的事项。按优先级排列：**P0 = 不做不能上线**，P1 = 上线前应完成，P2 = 上线后尽快。

---

## 本轮已补充

| 项目 | 位置 |
| --- | --- |
| 读取 CDN 请求头 `x-header-platform`、`x-header-bot`，集中管理所有 `x-header-*` | `src/lib/edge.ts`、`src/lib/platform.ts` |
| 按需刷新缓存接口（适配 Next 16 `revalidateTag(tag, profile)` 新签名） | `src/app/api/revalidate/route.ts` |
| robots.txt、sitemap.xml | `src/app/robots.ts`、`src/app/sitemap.ts` |
| 错误页（保留 PC/M 布局）、全局兜底错误页 | `src/app/{pc,m}/error.tsx`、`src/app/global-error.tsx` |
| 安全响应头、去掉 `X-Powered-By` | `next.config.ts` |
| 生产环境不再悄悄使用 mock 数据 | `src/config/env.ts` |
| Dockerfile 拷贝 `pnpm-workspace.yaml`；构建参数和 Server Actions 密钥（BuildKit secret） | `Dockerfile` |
| 静态资源上传脚本、发布后冒烟测试脚本 | `scripts/upload-static.sh`、`scripts/smoke-test.sh` |
| 单元测试（端识别、路由、请求库、工具函数，16 个用例） | `tests/*.test.mjs`，`pnpm test` |
| 一键检查 | `pnpm check` |
| 查询参数白名单：追踪参数不拆缓存、不让页面变动态 | `src/lib/router/query.ts`、路由表 `query` |
| 可缓存请求的 requestId 改用 traceparent（修复数据缓存永不命中） | `src/lib/request/index.ts` |
| test / pre / prod 三套环境 | `docs/env.md`、`env/`、`deploy/k8s/overlays/` |
| PC / M 拆分部署（app_pc / app_m） | `docs/split.md`、`deploy/k8s/base` |
| 两套页头页脚（main / checkout） | `app/{pc,m}/(main)`、`(checkout)` |
| 多页站跳转，GTM / vcr.js 每页执行 | `docs/mpa.md` |
| 每个路由单独配置 CDN 缓存时间（30m / 5m / none） | `src/config/routes.ts` 的 `cdn` 字段、`src/lib/router/cdn.ts` |
| 固定 Node 版本 | `.nvmrc`、`package.json` 的 `engines` |

---

## P0：不做不能上线


| # | 事项 | 说明 |
| --- | --- | --- |
| 1 | **建 Redis，配置 `REDIS_URL` 并 `REDIS_CACHE=on`**（缓存处理器代码已完成：`cache-handler.mjs`） | 多 pod 下 ISR 缓存不一致、`/api/revalidate` 只对一个 pod 生效（`docs/pod.md` 2.4）。选型前确认缓存处理库支持当前 Next 16 版本 |
| 2 | **确认 CloudFront Function 也关联到 `/api/*`** | 否则 BFF 请求不带 `x-header-platform`，全部落到 app_pc（`docs/split.md` 第 3 节） |
| 3 | **Java 接口评审** | 响应格式（目前假设 `{ code, message, data }`，改 `lib/request/interceptors.ts`）、错误码、登录 token 交接、分页格式、各接口路径（`services/*.ts` 里的 TODO） |
| 4 | **多站点 `[store]`** | US / CA / EU / DE…：按域名识别站点，`X-Site` 头目前写死 `us`；cookie 名按站点区分（账号不互通）；货币、语言、价格含税等站点配置 |
| 5 | **多语言（i18n）** | 页面文案目前写死英文；DE、FR-CA 等需要翻译。推荐 next-intl |
| 6 | **URL 301 映射** | 现网所有 URL 与新站对照，格式变化的旧 URL 在 proxy 里 301 |
| 7 | **SEO 完整性** | hreflang（多站点互相指向）、结构化数据 JSON-LD（Product、Offer、BreadcrumbList）、Open Graph；PC/M 内容一致 |
| 8 | **CI 构建机能访问 Java** | 构建时预渲染首页、分类、sitemap 需要请求 Java |
| 9 | **验证 CloudFront 对 `Vary: User-Agent` 的处理** | proxy 给页面加了 `Vary: User-Agent`（告诉搜索引擎这是同 URL 自适应）。上线前在 staging 确认 CloudFront 仍能命中缓存（响应头 `x-cache: Hit from cloudfront`）；如果影响命中率，改为只在源站返回、由 CloudFront 响应头策略移除 |
| 10 | **CloudFront 缓存策略** | Query 白名单包含 `_rsc`；Min TTL 0、Max TTL ≥ 86400（`docs/build.md` 2.4） |
| 11 | **固定 pnpm 版本** | package.json 加 `"packageManager": "pnpm@<本地 pnpm -v 的版本>"` |

---

## P1：上线前应完成

| # | 事项 | 说明 |
| --- | --- | --- |
| 0.1 | **首页、商品详情功能盘点** | 按 `docs/gap.md` 对照线上逐项核对；P0：区块协议、商品详情接口、页头登录态 / 购物车角标走 CSR、结构化数据 + Open Graph |
| 1 | 图片 | `next/image` 自定义 loader 接入现有图片 CDN（按 PC/M 输出不同尺寸、WebP/AVIF）；目前 `images.unoptimized: true` |
| 2 | 购物车、结算、支付 | 页面和 BFF 接口还没做；支付回调由 Java 处理 |
| 3 | 注册页提交 | 目前只有登录接了接口 |
| 4 | 埋点（配置 `NEXT_PUBLIC_GTM_ID`；构建时注入） | GTM / GA4 / 广告像素统一事件模型；与现网数据对齐 |
| 5 | Cookie 授权弹窗 | EU / UK / DE / CA 需要 opt-in（同意前不加载统计和广告脚本）+ Google Consent Mode v2 |
| 6 | 监控 | 结构化日志已完成（`docs/logging.md`），需运维配置 Fluent Bit → ES 和索引模板；Sentry（前端 + 服务端）；告警（`docs/capacity.md`） |
| 7 | 压测 | 按 `docs/capacity.md` 第 6 节在 pre 环境压测；和 Java 团队对齐容量（常规 300、大促 1000 次/秒） |
| 7.1 | 库存接口短缓存 | `/api/bff/goods/stock` 加 10–30 秒 CDN / 数据缓存，降低 Java 压力（`docs/capacity.md`） |
| 7.2 | 与 Java 约定 `X-Request-Id` | Java 日志记同名字段 `requestId`，两边日志在 ES 里关联 |
| 8 | BFF 接口防护 | WAF 对登录接口限流；写操作（POST）校验 `Origin` 头（CSRF 双保险，`SameSite=Lax` 已挡住大部分） |
| 9 | 时区 | 服务端渲染的日期按站点时区格式化（`formatDate` 传 `timeZone`），避免服务端和浏览器时区不同导致的 hydration 报错 |
| 10 | 爬虫请求 | `x-header-bot` 目前只用于调试响应头；可用于日志打标、BFF 限流、排除统计 |
| 11 | E2E 测试 | Playwright：站点 × 设备矩阵（桌面、iPad→PC、iPhone/安卓→M），覆盖浏览→加购→下单 |
| 12 | 透传 CDN 头给 Java | 如果 Java 需要知道 bot / 国家等信息，在 BFF（`authHttp`）里转发 `readEdge(headers).raw`。注意 ISR 页面不能读请求头 |

---

## P2：上线后尽快

| # | 事项 | 说明 |
| --- | --- | --- |
| 1 | sitemap 分片 | 商品超过 5 万条时用 `generateSitemaps()` 分片，数据来自 Java 分页接口 |
| 2 | 性能预算 | CI 里跑 Lighthouse，M 端首屏 JS 体积门禁；线上 web-vitals 上报 |
| 3 | Storybook | PC / M 组件各自的故事和视觉回归 |
| 4 | 预览环境 | 每个 PR 一个临时环境 |
| 5 | 依赖升级 | Renovate / Dependabot 自动提 PR |
