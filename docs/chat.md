# 讨论记录：vevor.com Next.js 重构

> 整理日期：2026-12-25
> 说明：按时间顺序整理的讨论要点，每一轮记录"问了什么 → 结论 → 产出"，不是逐字聊天记录。需求原话尽量保留。

---

## 一、已确认的决策（速查）

| 主题 | 决策 |
| --- | --- |
| 现状 | PC、M 两个独立的 Laravel 5 仓库，共用域名，AWS 按 User-Agent 分流 |
| 目标 | 一个 Next.js 项目同时渲染 PC 和 M，**同一个 URL**，按 UA 区分 |
| 范围 | **只做 Web 层**；API 由 Java 提供；运营后台已有，不做；废弃 Laravel |
| 站点 | US、CA、EU、DE 等多站点；**各站点账号不互通** |
| 平板 | 归 PC |
| 部署 | AWS EKS 多 pod（非自建 k8s）；CloudFront → ALB → pods |
| 迁移方式 | 不逐页迁移，按站点整体切换 |
| 首页/活动页 | 数据全部由 Java 接口提供（无独立 CMS） |
| 视觉 | 不改版，每个页面先做 demo，后续补充 |
| 目录结构 | `src/pc`、`src/m` 各自像独立仓库（`pages`、`components`、`icons`、`styles`），公共的放同级目录 |
| app 目录 | `src/app/pc`、`src/app/m` 两个版本，各自根布局（原 `[platform]` 动态目录，再早叫 `[device]`）；取数和 SEO 在 `src/loaders` 共用 |
| 路由 | 统一路由表 `src/config/routes.ts`，支持 `/:catSlug-c_:catId/:slug-p_:id` 这类规则 |
| 单端页面 | 只有 PC 有的页面，M 访问一律 M 端 404；反之亦然 |
| 样式 | Sass（SCSS）；PC 用 px，M 写 px 自动转 rem（375 设计稿，100px = 1rem） |
| 图标 | iconfont，PC、M 各一个项目，`pnpm icon <链接>` 自动更新 |
| 请求 | 基于 fetch 自封装，axios 风格拦截器；同一请求重复发起默认取消上一次，可按次关闭 |
| 端识别 | 线上读 CDN 写入的 `x-header-platform`（默认 pc）、`x-header-bot`；本地按 UA |
| Cookie | 登录 cookie 用 httpOnly；不提供"切换电脑版 / 手机版"（无 vv_view cookie） |
| 部署拆分 | 同一个镜像两组 pod：app_pc（`APP_PLATFORM=pc`）、app_m（`APP_PLATFORM=m`），ALB 按 `x-header-platform` 分流 |
| 布局 | 两套页头页脚：`main`（首页、列表、详情…）、`checkout`（购物车、结算），用路由组实现 |
| 跳转方式 | 多页站（MPA），每次跳转整页加载，不用 next/link / useRouter |
| 环境 | test（测试）、pre（预发）、prod（生产）；同一 commit 每个环境构建一个镜像（`<sha>-<env>`）；k8s base + overlays |
| 日志 | JSON 写 stdout → Fluent Bit → ES（与 Java 同一套），requestId 串联 Node 和 Java |
| CDN 缓存 | 每个路由在路由表最前面配置 `cdn`（30m / 5m / none），proxy 输出 `s-maxage` |

---

## 二、讨论过程

### 1. 初始方案

**问**：重构 vevor.com，PC、M 两个 Laravel 5 仓库，共用域名，AWS 按 UA 渲染不同项目。想用 Next.js 在一个项目里做，给建议和目录结构，写到 `/Users/yu/Documents/node`。

**结论**：采用"同 URL 自适应（Dynamic Serving）"：proxy 识别设备，内部 rewrite 到 `app/[device]/...`，地址栏不变；取数和 SEO 只写一份，视图分端。

**产出**：`ARCHITECTURE.md` v0.1。

### 2. 补充约束

**问**：准备废弃 Laravel；US、CA、EU、DE 等很多站点；平板归 PC；部署在 AWS；不考虑逐页迁移，给完整方案。

**产出**：`ARCHITECTURE.md` v1.0（多站点、渲染缓存策略、部署、上线方案、实施阶段）。

### 3. hello world 骨架

**问**：`[device]` 分为 pc、m，通过 UA 区分，路由都一样。先写 hello world 页面：首页、`/s/ice` 搜索、`/category` 分类、`/goods` 商品详情、`/login`、`/register`。

**产出**：`vevor-web/` 骨架（proxy 分流、6 个页面、切换电脑版/手机版）。

### 4. 范围收窄

**问**：只考虑 Web 层，API 由 Java 提供，admin 已有不用做。

**产出**：`ARCHITECTURE.md` v1.1，去掉后端和后台。

### 5. 多 pod 与静态资源

**问**：`/_next/static/* → S3`，我们部署是多 pod。

**结论**：多 pod 更需要静态资源放 S3（滚动发布时新旧版本混跑，旧页面要能拿到旧 JS）；另外要统一构建、Server Actions 密钥、共享 Redis 缓存。

**产出**：`next.config.ts`（buildId、deploymentId）、`Dockerfile`、`/api/health`、部署文档。

### 6. 业务确认

**问**：Java API 已有，到时人工评审对接；各站点账号不互通；首页/活动页数据全部 Java 接口提供；不考虑改版，每个页面先做 demo。

**结论**：登录 cookie 不设 Domain、按站点区分 cookie 名；首页区块协议建议 `[{ type, id, props }]`。

### 7. 部署平台

**问**：大概是用 AWS k8s，多 pod，没有自建 k8s。

**产出**：`deploy/k8s/`（Deployment、Service、Ingress/ALB、HPA、PDB）。

### 8. 目录结构调整

**问**：目前的目录结构不认可，想要 `src/PC/pages/home`、`src/PC/components`、`src/M/...`，以及 `utils`、`components` 等同级目录。PC、M 下面有点独立仓库的味道，公用逻辑放同一级，私有的放自己内部。

**结论**：合理，按此调整；建议目录用小写 `pc`、`m`；用 ESLint 禁止 pc / m 互相引用。

**产出**：`src/pc`、`src/m`、公共目录、`eslint.config.mjs` 边界规则。

### 9. 闪烁、统一路由、单端页面

**问**：① SSR 会不会在手机上先看到 PC 又闪到 M？② 没看到统一配置路由的地方。③ 有些页面 PC 有 M 没有、或反过来怎么办？

**结论**：① 不会，服务端判断后只输出一端的 HTML；风险在于 CDN 缓存键配错。② 新增 `src/config/routes.ts` 统一路由表 + `href.xxx()` 生成链接 + `pnpm check:routes` 校验。③ 路由表里配 `platforms`。

### 10. 安装启动、命名

**问**：安装包，怎么启动？`[device]` 为什么叫这个，有更优雅的名字吗？→ 用 `platform`。

**产出**：全项目 `device` → `platform`。

### 11. 动态 URL 规则

**问**：`https://www.vevor.com/diesel-heater-c_10321/vevor-diesel-air-heater-...-p_010918716540`，`/**/**-p_**` 是商品详情，`/s/**` 是搜索，`*` 是动态的，怎么配置？

**结论**：对外 URL 用 `pattern` 规则描述，内部 `page` 对应 app 目录；按顺序匹配，路由表外一律 404。

**产出**：`src/lib/router/pattern.ts`、`match.ts`；商品、分类、搜索规则。

### 12. 规则细化与样式

**问**：`fallback: { type: 'render' }` 什么意思？`/**-c_**/**-p_**` 才是商品详情。M 的 css 用 rem 吗，PC 用 px？

**结论**：商品规则改为第一段必须 `-c_数字`；M 写 px 用 postcss-pxtorem 自动转 rem，只转 `src/m/`。

### 13. 一批完善

**问**：消除 ESLint 警告；公共颜色变量；常用 utils；PC 有 M 没有的页面，M 访问一律 404（反之亦然）；页面上拿到 catId 和 id；哪些 SSR / CSR / ISR 写到页面里；请求要能像 axios 那样拦截。

**产出**：CSS 变量、utils、去掉 fallback 改为一律 404、`page: '/goods/[catId]/[id]'`、每个页面顶部注释渲染方式、`src/lib/request`（fetch + 拦截器，不用 axios，因为 Next 的缓存依赖 fetch）。

### 14. 图标、流转图、部署文档

**问**：utils 太分散，归类；PC、M 各有独立 iconfont（PC `font_3399028_cmry8tmq3to.css`，M `font_2751292_ucdut8l9g5e.css`），提供 `pnpm run icon xxx` 自动更新，首页分别展示 `icon-month_warranty_36`、`icon-worry_free`；第一次接触 Next.js，画详细的文件流转图；多 pod 怎么部署写清楚。中途追问：这里是不是也可以 httpOnly 设置 cookie？

**产出**：`utils/`（纯函数）与 `lib/`（router、platform、request）分开；`scripts/icon.mjs`、`icons.config.mjs`、`pc/m` 的 `Icon` 组件；`docs/FLOW.md`；`pod.md`；切换端的 cookie 改为 httpOnly。

### 15. Sass、ALB、BFF

**问**：css 用 less 还是 sass？pod.md 放到 docs；ALB 是啥？api 是放接口的地方吗，模拟几个接口，比如个人中心用很多接口，都是 CSR，PC、M 接口一样，放哪？中途追问：`_next/static` 是构建的静态资源吗？

**结论**：用 Sass（Next 内置支持）；ALB = AWS 的负载均衡器（类似 Nginx 反向代理）；`_next/static` 是构建产物。CSR 接口分四层：视图 → `hooks/` → `apis/` → `app/api/bff/` → `services/` → Java。

**产出**：scss + mixins、`docs/pod.md`（含名词解释）、个人中心 `/account` 及 mock 接口（登录、退出、资料、订单、地址、优惠券、库存）、SWR。

### 16. 请求头、ALB 文档、AJAX、取消请求

**问**：ALB 能拿到 UA 再加一个请求头判断 PC/M，项目直接用？写 `alb.md`；BFF 只能服务端用吗，没看到客户端 ajax。中途：同一个请求连续发两次可以取消上一次，调用时可以加参数不取消；`pnpm install` 报 `ERR_PNPM_IGNORED_BUILDS`。

**结论**：ALB 能读 UA 但不能按条件加请求头，放在 CloudFront Function 做；BFF 代码在服务端运行，由浏览器 AJAX 调用；取消重复请求只在浏览器实例默认开启（服务端实例被所有用户共用，开启会互相取消）、只对 GET 生效。

**产出**：`docs/alb.md`、搜索联想（GET + 取消）和新增地址（POST）示例、`cancelPrevious` / `cancelKey` / `cancel()`、`pnpm-workspace.yaml` 的 `allowBuilds`。

### 17. 上线流程

**问**：CloudFront Function 我们写入了很多请求头，比如 `x-header-bot=true`、`x-header-platform='pc'`（默认 pc）来渲染 PC 或 M；写上线和构建文档，怎么把缓存文件上传 S3，`npm run build` 后还要执行什么命令；看看还有哪些没考虑到的请补充。中途：`header?: string | null` 不是对象吗，里面有很多；上线完整流程写到 build.md，尽可能详细。

**结论**：`detectPlatform(req.headers, cookie)` 接收整个 headers 对象，CDN 头集中在 `src/lib/edge.ts`；`x-header-bot` 不用于渲染不同内容、不进缓存键；CloudFront Function 必须先看 `vv_view` cookie。

**产出**：`docs/build.md`（16 节完整上线流程）、`docs/todo.md`（待办与风险）、`scripts/upload-static.sh`、`scripts/smoke-test.sh`、`/api/revalidate`、robots / sitemap、错误页、安全头、单元测试（`pnpm test`）、`pnpm check`、Dockerfile 修复。

### 18. 聊天记录

**问**：我们之间的聊天过程记录 chat.md 记录一下。

**产出**：本文件。

### 19. 每个路由的 CDN 时间

**问**：要接入 CDN，每个路由 CDN 时间不一样，有 30 分钟、5 分钟，在每个路由前面加。

**结论**：路由表每个路由最前面加必填的 `cdn` 字段；proxy 按它输出 `Cache-Control: s-maxage=…`。已从 Next 16 源码确认：proxy 设置的 `Cache-Control` 不会被页面覆盖。CloudFront 缓存策略要 Min TTL 0、Max TTL ≥ 86400，Query 白名单必须包含 `_rsc`。

**产出**：`src/lib/router/cdn.ts`、路由表 `cdn` 字段、`tests/cdn.test.mjs`、`tests/proxy.test.mjs`、`docs/build.md` 11.2。

### 20. CDN 文档

**问**：加个 cdn.md。

**产出**：`docs/cdn.md`：整体结构、每个路由缓存时间（怎么配、怎么选、生成的响应头、两层缓存）、CloudFront 逐项配置（源站、行为、缓存策略、源站请求策略、Function 约定）、静态资源、缓存刷新（场景对照表）、验证命令、监控指标、常见问题、上线检查清单。

### 21. 拆分部署、两套布局、多页站

**问**：① 一个进程同时包括 PC、M，PC 挂了 M 也无法访问，想要两个启动命令 app_pc、app_m，能否实现？② 每个页面的 header、footer 可能不一样，一共两套：首页、列表、商品详情一套，购物车、结算另一套。③ 现在页面跳转头部没有更新，是 SPA 逻辑；vcr 和 GTM 需要每个页面加载一次（页面浏览），希望和 Laravel Blade 一样是多页站；列出会导致哪些 Next 组件无法使用。

**结论**：
① 可以，不拆代码：同一个镜像，`APP_PLATFORM=pc|m` 部署两组 pod，ALB 按请求头 `x-header-platform` 分流；隔离的是流量和资源，公共代码、Java、Redis 的故障仍会同时影响两端。
② 用 Next 路由组 `(main)`、`(checkout)`，路由表加必填 `layout` 字段并由 `check:routes` 校验。
③ 链接改为普通 `<a>`（`@/components/Link`）、JS 跳转用 `navigate()`，ESLint 禁止 next/link、next/form、useRouter；vcr.js 原来写在 `</body>` 之后（非法），移入 `<body>`；新增 GTM 组件。不能用：next/link、prefetch、useRouter 跳转、next/form、拦截路由、并行路由的保留效果；效果变化：Server Actions 的 redirect/revalidate 刷新、layout 状态保持、客户端缓存、loading.tsx、template.tsx。

**产出**：`docs/split.md`、`docs/mpa.md`；`deploy/k8s` 拆成 pc / m 两组；`dev:pc`、`dev:m`、`start:pc`、`start:m`；`pc|m/layouts`、Header / Footer / CheckoutHeader / CheckoutFooter；购物车、结算 demo；`components/Link.tsx`、`lib/navigate.ts`、`components/ThirdPartyScripts.tsx`。

### 22. app 目录拆成 pc / m

**问**：app_pc、app_m 的意思是 `[platform]_pc`、`[platform]_m`；`src/app/[platform]/layout.tsx` 可以分为 pc、m 两个版本吗？

**结论**：可以。`app/[platform]` 拆成 `app/pc`、`app/m` 两个真实目录（Next 支持多个根布局），各自有 `layout.tsx`（独立的 `<html>`、样式、脚本）。proxy 内部转发路径本来就是 `/pc/...`、`/m/...`，不用改。为避免两份页面文件逻辑跑偏：取数、metadata、404/301 放 `src/loaders` 共用；`revalidate`/`dynamic` 必须写在页面文件里，由 `check:routes` 检查两端一致；单端页面另一端不建文件，`assertPlatform` 删除。

**产出**：`src/app/pc/**`、`src/app/m/**`、`src/loaders/*`、`scripts/check-routes.mjs`（文件存在性 + 两端配置一致性）、ESLint（app/pc 不能引用 m，反之亦然）。

### 23. dev 同时启动两个

**问**：dev 启动两个 dev:pc、dev:m。

**结论**：`pnpm dev` 改为同时启动 PC（3001）、M（3002）两个进程；两个 next dev 不能共用 `.next`（锁冲突），所以 `next.config.ts` 用 `NEXT_DIST_DIR` 让开发进程各用 `.next-pc` / `.next-m`；原来的单进程模式改名 `pnpm dev:all`。

**产出**：`scripts/dev.mjs`（无新依赖；带前缀输出，一个退出全部退出）、package.json 脚本、`.gitignore` 加 `.next-*`。

### 24. 表单、Modal、Drawer 组件

**问**：`src/components` 加 form 文件夹，封装 Button、Input、Radio、Checkbox、Form，可以校验，考虑无障碍；封装 Modal、Drawer（左右上下），考虑无障碍、合理的动画，参考 antd。

**结论**：表单仓库和校验规则写成纯 TS（可单测），Form.Item 负责标签关联、aria 属性、错误播报、提交失败聚焦第一个错误；单选、复选用原生 input。Modal、Drawer 共用 overlay 层：Portal、焦点锁定与归还、Esc 只关最上层、背景 inert、滚动锁定、减少动态效果。动画参数参考 antd（Modal 从点击位置放大，Drawer 四方向滑入）。组件样式一份，尺寸由各端 CSS 变量决定（M 控件 ≥ 44px）。

**产出**：`src/components/form/*`、`src/components/Modal`、`src/components/Drawer`、`src/components/overlay/*`、演示页 `/ui`、LoginForm / AddressForm 改用新表单、`tests/form.test.mjs`、`docs/components.md`。

### 25. README 重写

**问**：app 里面是不是都运行在 Node 里面，怎么区分转发到 PC、M，loaders 是干啥的，文件都干啥的，README.md 详细写清楚。

**结论**：app 里的页面、布局、接口默认是 Server Component / Route Handler，运行在 Node；proxy 在 Next 16 固定运行在 Node.js 运行时（已在源码确认）；`'use client'` 组件在 Node 先渲染 HTML、再在浏览器 hydrate。PC / M 的"转发"是 proxy 在同一个 Node 进程内的 rewrite（内部路径 `/pc/...`、`/m/...`，地址栏不变），线上先由 CloudFront Function 写 `x-header-platform`、ALB 分到 app_pc / app_m。loaders 是"一个页面需要的数据 + SEO"，PC、M 两个页面文件共用，避免两边写成不一样。

**产出**：`README.md` 全部重写（代码运行位置、请求流程、loaders、每个文件的作用、路由表、新增页面步骤等）。

### 26. 字体

**问**：把 vevorstatic.com 上的 iconfont.42aabee.woff2、InterTight-400、InterTight-700 下载下来引入，`@font-face { font-display: swap; font-family: Inter Tight; font-weight: 400/700 }`。

**结论**：沙箱无法访问 vevorstatic.com，写了 `pnpm fonts` 本地下载（校验 woff2 文件头）。用 `next/font/local` 引入：生成同样的 @font-face，并自动预加载、生成校准兜底字体减少 CLS、输出带 hash 的静态文件。字体变量挂在两个根布局的 `<html>`，`--font-family` 改为 Inter Tight 优先。老站 iconfont 只有字体没有类名映射，单独注册为 `--font-vevor-icon`，建议新图标走 `pnpm icon`。

**产出**：`scripts/fonts.mjs`、`src/styles/fonts.ts`、`src/styles/fonts/`、两个根布局、`_variables.scss`、README。

### 27. 字体文件已放入

**问**：三个字体已拖进来，基本不会变。

**结论**：文件保留原名放在 `src/styles/fonts/`（已校验都是 woff2），`fonts.ts` 改为引用原文件名；字体基本不变，删除 `pnpm fonts` 下载脚本。

### 28. 去掉"切换电脑版 / 手机版"

**问**：（解释 PC / M 转发流程后）cookie `vv_view`，用户点过"切换电脑版 / 手机版"时才有——这个不要。

**结论**：只按设备判断端。删除 `vv_view` cookie、`/api/view` 接口、`ViewSwitch` 按钮（PC / M 页脚）；`detectPlatform(headers)` 不再接收 cookie，优先级为 APP_PLATFORM > x-header-platform > CloudFront 设备头 > UA；CloudFront Function 参考实现只看 UA；文档里所有相关说明、检查项一并删除。ESLint 忽略 `.next-pc`、`.next-m`。

### 29. rewrite 之后

**问**：`NextResponse.rewrite(url)` 是不是就是到 app 下面找哪个文件夹，React 来渲染？

**结论**：是。rewrite 只改内部路径（不跳转、不再发请求），Next 按路径从外到内收集 layout + page，在 Node 里用 React 渲染成 HTML；浏览器只 hydrate `'use client'` 组件；有 ISR/SSG 缓存时不重新渲染。

### 30. 构建目录、缓存查找顺序、多 pod 缓存

**问**：开发多了 `.next-m`、`.next-pc`，`.next` 还要吗，打包上传怎么区分 PC、M？页面有缓存时请求先到哪找缓存，没有 CDN 怎么办，多 pod 对 Next 缓存有影响吗，怎么部署，写到 build.md。

**结论**：`.next-pc/.next-m` 只是开发缓存；生产只有 `.next`，构建一次、一个镜像、S3 一次，PC/M 不分开打包。查找顺序是 CDN → pod 的 Next 缓存（内存 + `.next/server/app`、`.next/cache/fetch-cache`）→ 渲染；没有 CDN 时 Next 缓存照常生效。多 pod 下默认每个 pod 一份缓存（已在 Next 16 源码确认：tag 失效记录是进程内存 Map），导致版本不一致、revalidate 只刷一个 pod、Java 压力按 pod 数放大；解决方案是 Redis 共享 cacheHandler + `cacheMaxMemorySize: 0`。

**产出**：`docs/build.md` 第 17 节。

### 31. 缓存存什么、多大、Redis 缓存处理器

**问**：这个 cache 这么大，怎么放到缓存里面，Next.js 要怎么做？这个缓存是接口缓存吗？要的话把 `cache-handler.mjs` 写出来。

**结论**：Next 缓存不只是接口缓存，分页面缓存（ISR/SSG 的 HTML + RSC）和数据缓存（服务端 fetch Java 的响应）；按需生成、gzip、自动过期、Redis LRU 淘汰，所以不需要放下整个站。已在 Next 16 源码确认：自定义处理器时 revalidateTag 不会同步到其他 pod，所以 tag 失效记录存在 Redis 并在每次读取时检查。页面缓存按 GIT_SHA 隔离，接口数据缓存跨版本共用；Redis 故障时读当作未命中、写忽略。

**产出**：`cache-handler.mjs`、`cache-handler/core.mjs`、`next.config.ts`（生产启用 cacheHandler + cacheMaxMemorySize: 0）、`redis` 依赖、`tests/cache-handler.test.mjs`（模拟两个 pod）、`docs/build.md` 17.5–17.8。

### 32. Redis 开关、缓存种类

**问**：加开关来决定是否启用 Redis 缓存；Next cache 分为哪些种类，每个类干啥的。

**结论**：开关 `REDIS_CACHE=on|off`（默认 off），在 cache-handler.mjs 运行时读取，改 ConfigMap 重启 pod 生效，不需要重新构建（next.config 会被 standalone 固化，所以不在那里判断）；off 时不加载 redis 包，用每个 pod 内存；`/api/health` 返回当前缓存模式。Next 缓存：整页缓存（APP_PAGE）、数据缓存（FETCH）、请求内去重（React.cache）、客户端路由缓存（多页站不存在）、'use cache'（未用）、图片缓存（已关闭）；另有 CDN、静态资源、SWR。

**产出**：`resolveCacheMode`（core.mjs，有单测）、cache-handler.mjs、health、configmap、`.env.example`、`docs/cache.md`。

### 33. 缓存文档整合、容量、日志、多环境

**问**：cache 相关都写进 cache.md（包括沟通中的思考）；Next 缓存分析哪些会用到；日 50 万、高峰 100 万访问扛得住吗；调 Java、自己接口、Node 服务都要打日志分析线上问题，推荐什么方案。中途补充：环境有测试 test、预发 pre、生产 prod，都配置起来；Java 现在用的是 ES。

**结论**：
- 缓存：`docs/cache.md` 成为唯一的缓存文档（build.md §17 只保留构建目录和指向），整理了每个页面用哪些缓存、什么情况不进缓存、13 条设计决策。用：整页缓存、数据缓存、请求内去重、按需刷新；不用：客户端路由缓存（多页站）、`'use cache'`、图片优化缓存。
- 容量：按 PV 估算，高峰 100 PV/秒（压测目标 300），回源 Node 的流量不到 1 个 pod，现有 3+3 约 10 倍余量；瓶颈在 Java（不缓存的 BFF 约 250–300 次/秒）和突发扩容速度；建议库存短缓存、WAF 限流、大促前提前扩容、pre 环境压测。
- 日志：Java 用 ES，Node 也进同一个 ES；应用只写 stdout JSON（`@timestamp`、env、platform、version、requestId），Fluent Bit 采集；页面访问日志用 CloudFront / ALB 的，Node 记 BFF 访问、Java 慢请求 / 失败、未捕获异常。requestId 由 proxy 生成并透传给 Java（`X-Request-Id`），需和 Java 约定字段名。
- 环境：NEXT_PUBLIC_* 和 SSG 页面、robots 在构建时固定，所以同一 commit 每个环境构建一个镜像；构建配置 `env/<env>.env`，运行时配置 `overlays/<env>/configmap.env`，密钥在 Secrets Manager；非生产环境 robots 禁止收录 + `X-Robots-Tag: noindex`。

**产出**：`docs/cache.md`（重写）、`docs/capacity.md`、`docs/logging.md`、`docs/env.md`；`src/lib/logger.ts`、`src/instrumentation.ts`、BFF 访问日志与 requestId、请求库日志、proxy requestId 与 noindex、`tests/logger.test.mjs`；`env/*.env`、`scripts/build.mjs`、`pnpm build:<env>`、Dockerfile `APP_ENV`；`deploy/k8s/base` + `overlays/test|pre|prod`。

### 34. Java 地址

**问**：`JAVA_API_BASE_URL=http://java-gateway.pre.internal` 这个 Java 叫什么名字？我看 Java 调的是 com.order-vevor.com，理解是分两种：一种是这种，一种是 fetch 在内网调用。

**结论**：`java-gateway.*.internal` 是占位值。同一个 Java 服务有公网域名和内网地址两种访问方式，调用方式都是 fetch，区别是网络路径；Node 服务端建议用内网地址（快、省流量、不被 WAF 限流、不暴露），浏览器只调本站 BFF。内网地址未拿到前 test 可临时用公网域名。

**产出**：`docs/env.md` 第 8 节。

### 35. 参照 PHP 的调用方式

**问**：我看 PHP 调用 Java 是这样（com.order-vevor.com），我们重构的项目怎么做？

**结论**：Node 接替 PHP 的服务端角色，先照 PHP 的方式调（同样的地址、公共请求头、鉴权、返回格式），再优化。用 `nslookup` 在 PHP 服务器上确认该域名解析到内网还是公网 IP：内网则直接沿用；公网则先用、同时申请内网地址。需要从 PHP 项目里整理出各环境地址、公共请求头 / 签名、登录态传递方式、返回格式、超时和接口清单。

**产出**：`docs/env.md` 8.1。

### 36. ES 日志配置

**问**：ES 日志那加上了吗？

**结论**：应用侧上一轮已完成（JSON 日志、@timestamp、requestId 等）；这轮把运维侧配置也放进仓库：Fluent Bit 采集配置、ES 索引模板、ILM 保留策略。部署 Fluent Bit、建索引模板和 Kibana 索引模式由运维执行。

**产出**：`deploy/logging/fluent-bit.conf`、`es-index-template.json`、`es-ilm-policy.json`。

### 37. 总体架构图

**问**：补一下总的架构流程图，docs 里面。

**产出**：`docs/architecture.md`：全景图（CDN / WAF / S3 → ALB → EKS 两组 pod → Redis / Java，日志 → ES）、页面请求路径、BFF 接口路径、代码分层、缓存分层、日志、构建发布、环境对比、Mermaid 版本、文档索引。

### 38. Next 自身缓存详解

**问**：详细介绍 Next 本身的缓存，写 next_cache.md，越详细越好。

**结论 / 产出**：`docs/next_cache.md`（基于 16.5.3 源码核对）：五种缓存（请求内去重、数据缓存、整页缓存、客户端路由缓存、'use cache'）、fetch 默认不缓存及判定规则、路由段配置、ISR 时间线、Cache-Control 生成规则、cacheLife 档位、revalidateTag 第二参数 / updateTag / refresh、缓存处理器接口、开发与生产差异、静态动态判断流程、响应头与调试、12 个误区、13→16 版本变化、对照本项目。
核对源码时发现：**fetch 的请求头全部参与数据缓存 key**（只排除 traceparent / tracestate），请求库给可缓存请求加的随机 X-Request-Id 会让缓存永不命中 → 已修复：可缓存请求改用 traceparent 传 requestId。

### 39. 查询参数与线上功能盘点

**问**：上述缓存是按页面 URL 缓存的吗，带不带 `?` 后面的参数？分析 vevor.com 首页、商品详情，看哪些已考虑、哪些没考虑，加到项目里。

**结论**：整页缓存按路径（不带参数，读 searchParams 会变动态）；数据缓存带 URL 参数和请求头；CDN 只按白名单。广告追踪参数会拆碎 CDN 缓存 → 新增路由表 `query` 白名单，proxy 去掉其余参数（追踪参数永远去掉），地址栏不变不影响埋点。vevor.com 在工作环境里无法访问，按跨境电商通用功能整理首页、商品详情盘点表，P0 是区块协议、商品详情接口、页头登录态 / 购物车走 CSR、结构化数据。

**产出**：`src/lib/router/query.ts`、路由表 `query` 字段、proxy、测试；`docs/next_cache.md` 第 15 节、`docs/cache.md`、`docs/cdn.md`；`docs/gap.md`；`docs/todo.md`。

### 40. 后续

后续讨论继续追加在这里。

---

## 三、文档索引

| 文件 | 内容 |
| --- | --- |
| `../ARCHITECTURE.md` | 总体方案 |
| `README.md` | 项目说明、目录约定、路由表、样式、接口、请求库、图标 |
| `docs/FLOW.md` | 请求流转图、目录职责、渲染方式、新增页面步骤 |
| `docs/pod.md` | 多 pod（EKS）部署与名词解释 |
| `docs/alb.md` | ALB、CDN 请求头方案 |
| `docs/components.md` | 公共组件：表单、Modal、Drawer |
| `docs/split.md` | PC / M 拆分部署 |
| `docs/mpa.md` | 多页站与不可用的 Next 功能 |
| `docs/cdn.md` | CDN（CloudFront）配置手册 |
| `docs/architecture.md` | 总体架构图 |
| `docs/next_cache.md` | Next.js 自身缓存详解 |
| `docs/gap.md` | 首页 / 商品详情功能盘点 |
| `docs/cache.md` | 缓存完整说明 |
| `docs/env.md` | test / pre / prod 环境 |
| `docs/logging.md` | 日志方案 |
| `docs/capacity.md` | 容量评估 |
| `docs/build.md` | 构建与上线完整流程 |
| `docs/todo.md` | 上线前待办与风险清单 |
| `docs/chat.md` | 本讨论记录 |

## 四、仍待确认

1. 完整站点清单（域名、语言、币种）。
2. Java 接口评审：响应格式、错误码、登录 token 交接、缓存刷新通知。
3. CDN 的 CloudFront Function 是否也关联到 `/api/*`。
4. M 端设计稿宽度是否为 375（当前按 375 配置）。
5. 本地 pnpm 版本，写入 `packageManager`。
