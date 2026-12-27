# 总体架构

一页看懂整个系统：请求怎么走、代码怎么分层、缓存在哪、日志去哪、怎么发布、有几套环境。每一块的细节在对应文档里（每节末尾标注）。

---

## 1. 全景图

```
                                          用户（PC 浏览器 / 手机浏览器 / 爬虫）
                                                         │  https://www.vevor.com/...
                                                         ▼
┌──────────────────────────────────────────── CloudFront（CDN）+ WAF ─────────────────────────────────────────────┐
│  WAF：托管规则、Bot Control、限流                                                                                   │
│  CloudFront Function（viewer request）：按 User-Agent 写请求头 x-header-platform: pc | m、x-header-bot: true          │
│                                                                                                                │
│  /_next/static/*  ────────────────────────────────────────────▶ S3（JS / CSS / 字体，缓存 1 年）                    │
│  /api/*           ── 不缓存 ──────────────────────────────┐                                                       │
│  /*（页面）        ── 缓存键：域名 + x-header-platform + URL │  时间 = 路由表 cdn（5m / 30m / none）                    │
│                       命中 → 直接返回（大部分请求到此结束）  │                                                       │
└──────────────────────────────────────────────────────┬───┴───────────────────────────────────────────────────────┘
                                                       │ 未命中 / 接口
                                                       ▼
┌──────────────────────────────────────────────── ALB（负载均衡）─────────────────────────────────────────────────┐
│     x-header-platform = m  ──────────────▶ 目标组 vevor-web-m          其他 ──────────────▶ 目标组 vevor-web-pc        │
└────────────────────────┬─────────────────────────────────────────────────────────────────────┬─────────────────┘
                         ▼                                                                     ▼
┌──────────────── EKS：app_m（APP_PLATFORM=m）────────────────┐   ┌──────────────── EKS：app_pc（APP_PLATFORM=pc）──────────────┐
│  pod × N（HPA 3–40，跨 3 个可用区）                           │   │  pod × N（HPA 3–30）                                        │
│  ┌─────────────────── Node 进程（node server.js）──────────┐ │   │  同一个镜像，只服务 PC                                        │
│  │ proxy.ts：判断端 → 匹配路由表 → rewrite 到 /m/…           │ │   │                                                           │
│  │           → 写 Cache-Control、x-request-id               │ │   │                                                           │
│  │ app/m/**：页面（SSR / ISR / SSG）                         │ │   │                                                           │
│  │ app/api/bff/**：给浏览器的接口                             │ │   │                                                           │
│  │ app/api/revalidate：刷新缓存                              │ │   │                                                           │
│  └────────┬──────────────────────────────┬────────────────┘ │   └──────────────────────────┬────────────────────────────────┘
└───────────┼──────────────────────────────┼──────────────────┘                              │
            │ 读写页面缓存 / 数据缓存          │ fetch（内网，X-Request-Id）                       │（同左）
            ▼                              ▼                                                ▼
   ┌────────────────────┐        ┌───────────────────────────┐
   │ ElastiCache Redis  │        │ Java API（com.order-vevor…）│◀── 数据变更后调 POST /api/revalidate（刷新 Next 缓存）
   │ Next 缓存（共享）     │        │ 商品、分类、用户、订单…        │
   │ REDIS_CACHE=on/off │        └─────────────┬─────────────┘
   └────────────────────┘                      │
                                               ▼
                                    ES / 数据库（Java 侧）

日志：pod stdout（JSON）──▶ Fluent Bit（每个节点）──▶ Elasticsearch（与 Java 同一个）──▶ Kibana
密钥：AWS Secrets Manager ──▶ k8s Secret（Server Actions 密钥、revalidate 密钥）
```

一句话：**CDN 挡住大部分流量；没命中的按 PC / M 分到两组 pod；pod 里 proxy 按路由表把 URL 改写到 `app/pc` 或 `app/m` 渲染；数据来自 Java，缓存放 Redis；日志进 ES。**

---

## 2. 一个页面请求的完整路径

以手机打开商品详情 `/diesel-heater-c_10321/vevor-…-p_010918716540` 为例：

```
 ① 浏览器 ──▶ CloudFront
              CloudFront Function：iPhone UA → x-header-platform: m
              缓存命中？ ──是──▶ 返回 HTML（结束）
                  │否
 ② ALB：x-header-platform = m ──▶ app_m 的某个 pod
                  │
 ③ proxy.ts（src/proxy.ts）
      detectPlatform()   → m        （APP_PLATFORM > x-header-platform > UA）
      matchRoute()       → goods    （src/config/routes.ts，取出 catId、id）
      rewrite            → /m/goods/10321/010918716540（地址栏不变）
      响应头             → Cache-Control: s-maxage=300、x-request-id
                  │
 ④ Next 找文件
      src/app/m/layout.tsx                         M 根布局（html.m、m.scss、字体、GTM / vcr）
      src/app/m/(main)/layout.tsx                  M 主站页头页脚
      src/app/m/(main)/goods/[catId]/[id]/page.tsx
                  │
 ⑤ Next 整页缓存（Redis）命中？ ──是──▶ 返回 HTML
                  │否
 ⑥ 渲染：loaders/goods.ts（取数、404、301、SEO）
            → services/goods.ts → http（数据缓存命中就不请求）→ Java
            → src/m/pages/goods（M 的视图）
            → HTML 写入 Redis，返回
                  │
 ⑦ CloudFront 按 s-maxage 缓存 5 分钟 → 返回浏览器
                  │
 ⑧ 浏览器显示 HTML（首屏就是 M 版，不闪）→ 下载 JS → hydrate 'use client' 组件
      库存：StockStatus → hooks/useStock → apis/goods → GET /api/bff/goods/stock（见第 3 节）
      GTM、vcr.js：每次整页加载执行一次（多页站）
```

细节：`docs/FLOW.md`、`docs/split.md`、`docs/mpa.md`、`docs/cdn.md`。

---

## 3. 浏览器接口请求（BFF）

```
'use client' 组件（pc/pages 或 m/pages、components）
   → hooks（SWR：缓存、去重、自动刷新）
   → apis（clientHttp：重复请求自动取消、401 跳登录）
   → fetch /api/bff/...（同域，自动带 httpOnly 登录 cookie）
   → CloudFront /api/*（不缓存）→ ALB → pod
   → app/api/bff/**/route.ts
        bff()：生成 requestId、访问日志 bff.access、统一错误格式
   → services（authHttp：cookie 里的 token → Authorization；X-Request-Id 透传）
   → Java
```

浏览器不直接调 Java：token 在 httpOnly cookie 里前端读不到；同域没有跨域问题；BFF 可以合并、裁剪接口。细节：`README.md` 第 10 节。

---

## 4. 代码分层

```
                         src/proxy.ts                         请求入口：判断端、路由、rewrite、CDN 缓存头
                               │
          ┌────────────────────┼─────────────────────┐
          ▼                    ▼                     ▼
   src/app/pc/**        src/app/m/**          src/app/api/**        路由层：页面文件、布局、接口
   （PC 页面文件）        （M 页面文件）          （BFF、revalidate、health）
          │                    │                     │
          └─────────┬──────────┘                     │
                    ▼                                │
             src/loaders/*      两端共用：页面数据 + SEO + 404/301
                    │                                │
                    └──────────────┬─────────────────┘
                                   ▼
                            src/services/*        服务端调 Java（一个接口一个函数）
                                   │
                            src/lib/request       请求库：http / authHttp（服务端）、clientHttp（浏览器）
                                   │
                                  Java

视图：src/pc/{pages,layouts,components,icons,styles}   src/m/{…}（两端互不引用，ESLint 检查）
共用：src/components（表单、Modal、Drawer…）、src/hooks、src/apis、src/utils、src/types、src/styles
配置：src/config/routes.ts（路由表：CDN 时间、布局、URL 规则、哪些端有）、src/config/env.ts
基础：src/lib/platform.ts、edge.ts、router/*、logger.ts、bff.ts、navigate.ts
```

细节：`README.md` 第 5、7 节。

---

## 5. 缓存分层

```
⓪ 浏览器      静态资源 1 年；HTML 不缓存（max-age=0）
① CDN         整个 HTML，PC / M 分开；时间 = 路由表 cdn
② 整页缓存     ISR / SSG 渲染好的 HTML；时间 = 页面 revalidate ┐
③ 数据缓存     fetch Java 的响应；时间 = next.revalidate      ┴─ 存在 Redis（REDIS_CACHE=on）或 pod 内存（off）
④ 请求内去重   一次渲染内（React.cache）
⑤ SWR         浏览器里的接口数据（个人中心、库存）

刷新：Java 数据变更 → POST /api/revalidate（tag）刷 ②③ → 必要时 CloudFront 失效刷 ①
```

细节：`docs/cache.md`。

---

## 6. 日志与监控

```
Node 代码                                          运维
─────────────────────────────                     ──────────────────────────────────────────────
logger（src/lib/logger.ts）                         Fluent Bit（DaemonSet）── 解析 JSON、补 k8s 信息
  bff.access、upstream.slow / fail、                     │
  request.error、cache.fail …                           ▼
  每条带 @timestamp、env、platform、version、requestId    Elasticsearch：vevor-web-<env>-YYYY.MM.DD
        │ stdout（一行一条 JSON）                          │（与 Java 同一个集群，requestId 关联）
        └───────────────────────────────────────────────▶ Kibana：查询、看板、告警

requestId：proxy 生成 → 响应头 x-request-id（浏览器可见）→ BFF 日志 → X-Request-Id 传给 Java
其他：CloudFront / ALB 访问日志（S3）、CloudWatch 指标（ALB、Redis、pod）、Sentry（前端错误，待接入）
```

细节：`docs/logging.md`、`docs/capacity.md`（告警阈值）。

---

## 7. 构建与发布

```
开发者 ──PR──▶ main
                │  CI：pnpm check（lint、类型、路由表、端识别、单元测试）
                │
                ├─▶ test：docker build --build-arg APP_ENV=test（读 env/test.env）
                │        镜像 vevor-web:<sha>-test → ECR
                │        .next/static → S3（vevor-web-assets-test）
                │        kubectl apply -k deploy/k8s/overlays/test        （自动）
                │
                └─▶ 手动触发：同一个 commit 构建 <sha>-pre、<sha>-prod 两个镜像，各自上传静态资源
                         发布 pre → 冒烟测试 → 回归
                         审批 → 发布 prod：先 eu-central-1，再 us-east-1
                                 每个区域：PC、M 两个 Deployment 滚动发布（先起新 pod 再下旧 pod）
                                 冒烟测试失败自动回滚

每个环境内：只构建一次、一个镜像给 PC / M 两组 pod、静态资源上传一次（先于 pod 上线）
```

细节：`docs/build.md`、`docs/env.md`、`docs/pod.md`。

---

## 8. 环境

```
                 test                       pre                         prod
              ─────────────            ─────────────               ──────────────────────────
域名           www-test.vevor.com       www-pre.vevor.com           www.vevor.com（多站点后续接入）
namespace      vevor-web-test           vevor-web-pre               vevor-web
pod（PC/M 各）  1–2                      2–4                          3–30 / 3–40
Redis 缓存      off                      on                           on
Java           测试                      预发                          生产（内网）
收录           禁止（noindex）           禁止（noindex）                允许
区域           非生产集群                 非生产集群                     us-east-1 + eu-central-1

配置：构建时 env/<env>.env；运行时 deploy/k8s/overlays/<env>/configmap.env；密钥 Secrets Manager
```

细节：`docs/env.md`。

---

## 9. Mermaid 版本（GitHub、GitLab、多数编辑器可直接渲染）

```mermaid
flowchart TB
  U[用户：PC / 手机 / 爬虫] --> CF

  subgraph CDN["CloudFront + WAF"]
    CF[CloudFront Function<br/>写 x-header-platform、x-header-bot]
    C1{页面缓存命中?}
    CF --> C1
  end

  CF -- "/_next/static/*" --> S3[(S3 静态资源)]
  C1 -- 命中 --> U
  C1 -- "未命中 / /api/*" --> ALB

  ALB{ALB<br/>x-header-platform} -- m --> M
  ALB -- pc --> PC

  subgraph EKS["EKS"]
    subgraph M["app_m：APP_PLATFORM=m"]
      MP[proxy.ts → app/m/**<br/>api/bff/**]
    end
    subgraph PC["app_pc：APP_PLATFORM=pc"]
      PP[proxy.ts → app/pc/**<br/>api/bff/**]
    end
  end

  MP <--> R[(Redis<br/>Next 页面 / 数据缓存)]
  PP <--> R
  MP -- "fetch 内网 + X-Request-Id" --> J[Java API]
  PP -- "fetch 内网 + X-Request-Id" --> J
  J -- "POST /api/revalidate" --> ALB

  MP -. stdout JSON .-> FB[Fluent Bit]
  PP -. stdout JSON .-> FB
  FB --> ES[(Elasticsearch)] --> K[Kibana]
  J -. 日志 .-> ES
```

---

## 10. 文档索引

| 主题 | 文档 |
| --- | --- |
| 项目说明、目录、每个文件的作用 | `README.md` |
| 代码流转、新增页面 | `docs/FLOW.md` |
| PC / M 拆分部署 | `docs/split.md` |
| 多页站 | `docs/mpa.md` |
| 公共组件 | `docs/components.md` |
| 缓存 | `docs/cache.md` |
| CDN 配置 | `docs/cdn.md` |
| ALB、CDN 请求头 | `docs/alb.md` |
| 多 pod 部署（EKS） | `docs/pod.md` |
| 环境 | `docs/env.md` |
| 构建与上线 | `docs/build.md` |
| 日志 | `docs/logging.md` |
| 容量评估 | `docs/capacity.md` |
| 待办与风险 | `docs/todo.md` |
| 讨论记录 | `docs/chat.md` |
