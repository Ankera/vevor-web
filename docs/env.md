# 环境：test（测试）、pre（预发）、prod（生产）

## 1. 总览

| | 本地 local | 测试 test | 预发 pre | 生产 prod |
| --- | --- | --- | --- | --- |
| 用途 | 开发 | 日常联调、测试同学验收 | 上线前最后验证，配置和数据尽量与生产一致 | 正式环境 |
| 域名（占位，按实际改） | localhost:3001 / 3002 | www-test.vevor.com | www-pre.vevor.com | www.vevor.com |
| Java | mock 或测试 Java | 测试 Java | 预发 Java | 生产 Java |
| k8s namespace | — | `vevor-web-test` | `vevor-web-pre` | `vevor-web` |
| pod（PC / M 各） | — | 1–2 | 2–4 | 3–30 / 3–40 |
| Redis 缓存 | 不用 | off（单 pod 足够，省一个 Redis） | **on**（和生产一致，验证缓存行为） | **on** |
| 日志级别 | debug（易读文本） | debug | info | info |
| 搜索引擎收录 | 禁止 | **禁止** | **禁止** | 允许 |
| 发布 | — | 合并到 main 自动 | 手动触发 | 预发验证后手动审批 |

非生产环境禁止收录：`/robots.txt` 输出 `Disallow: /`，所有页面响应头加 `X-Robots-Tag: noindex, nofollow`。否则测试站被 Google 收录，会和正式站抢排名、产生重复内容。

## 2. 配置放在哪

配置分三类，放在不同地方：

| 类型 | 什么时候生效 | 放哪 | 例子 |
| --- | --- | --- | --- |
| **构建时配置** | `pnpm build` 时写进产物，改了要重新构建 | `env/test.env`、`env/pre.env`、`env/prod.env`（提交 git） | `APP_ENV`、`SITE_URL`、`JAVA_API_BASE_URL`（构建时预渲染要用）、`NEXT_PUBLIC_GTM_ID` |
| **运行时配置** | pod 启动时读取，改了重启 pod 即可 | `deploy/k8s/overlays/<env>/configmap.env`（提交 git） | `JAVA_API_BASE_URL`、`REDIS_CACHE`、`REDIS_URL`、`CACHE_PREFIX`、`LOG_LEVEL` |
| **密钥** | 运行时（Server Actions 密钥构建时也要） | AWS Secrets Manager → k8s Secret `vevor-web-secret`（**不提交 git**） | `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`、`REVALIDATE_SECRET` |

`NEXT_PUBLIC_` 开头的变量会被打进浏览器 JS，只能是公开信息，并且只在构建时生效。

```
env/
├── test.env      构建时配置
├── pre.env
└── prod.env
deploy/k8s/
├── base/                         公共清单（Deployment、Service、Ingress、HPA、PDB…）
└── overlays/
    ├── test/
    │   ├── kustomization.yaml    namespace、镜像、pod 数、资源、证书
    │   └── configmap.env         运行时配置
    ├── pre/
    └── prod/
```

各环境之间不共享任何东西：namespace、Redis（`CACHE_PREFIX` 也不同）、S3 桶、CloudFront、Java、密钥都分开。

## 3. 构建

```bash
pnpm build:test     # = node scripts/build.mjs test：读 env/test.env，再 next build
pnpm build:pre
pnpm build:prod
```

已经存在的环境变量优先于 env 文件（CI 里可以临时覆盖）。Docker：

```bash
docker build --build-arg APP_ENV=pre --build-arg GIT_SHA=$GIT_SHA \
  --secret id=next_sa_key,env=NEXT_SERVER_ACTIONS_ENCRYPTION_KEY -t $IMAGE:$GIT_SHA-pre .
```

### 为什么每个环境单独构建一次

理想情况是"一个镜像从 test 一路推到 prod"，但 Next.js 有两类内容在构建时就固定了：

1. `NEXT_PUBLIC_*`（例如 GTM ID）打进了浏览器 JS；
2. SSG 页面（登录、注册等）和 `robots.txt` 在构建时生成，里面有 `SITE_URL`、是否允许收录。

所以采用：**同一个 commit，每个环境构建一个镜像**，tag 为 `<git sha>-<env>`。代码完全相同，只是构建时配置不同。

- 同一个环境内仍然**只构建一次**：该环境的 PC、M 两组 pod 用同一个镜像，静态资源上传一次（多 pod 一致性不受影响，`docs/pod.md`）。
- pre 和 prod 由**同一次 CI 运行、同一个 commit** 同时构建，pre 验证通过后把 prod 镜像发上去。
- 两个镜像的差别只有 `env/pre.env` 和 `env/prod.env` 的内容，代码审查时一眼可见。

## 4. 部署

```bash
cd deploy/k8s/overlays/pre
kustomize edit set image vevor-web=$IMAGE:$GIT_SHA-pre
kubectl apply -k .
kubectl -n vevor-web-pre rollout status deploy/vevor-web-pc deploy/vevor-web-m
```

静态资源上传到该环境自己的桶：`S3_BUCKET=vevor-web-assets-pre pnpm upload:static ./static`。

确认环境：

```bash
curl -s https://www-pre.vevor.com/api/health
# {"ok":true,"env":"pre","version":"abc123","platform":"m","cache":"redis"}
```

日志里每条都带 `env` 字段（`docs/logging.md`）。

## 5. 发布流程

```
开发分支 ──PR──▶ main
                 │ CI：pnpm check
                 ├─▶ 构建 test 镜像 → 上传 test 静态资源 → 发布 test（自动）
                 │       测试同学验收
                 └─▶ 手动触发"发布预发"
                         同一个 commit 构建 pre、prod 两个镜像，各自上传静态资源
                         发布 pre → 冒烟测试 → 回归验证
                         手动审批"发布生产"
                         发布 prod（先 EU 再 US）→ 冒烟测试 → 观察 30 分钟
```

GitHub Actions 用 `environment`（test / pre / production）控制：每个环境独立的密钥、变量和审批人。完整示例见 `docs/build.md` 第 15 节，按上面的流程把构建步骤加上 `APP_ENV`、镜像 tag 加上 `-<env>`、部署路径改为 `deploy/k8s/overlays/<env>`。

## 6. 每个环境需要准备的 AWS 资源

| 资源 | test | pre | prod |
| --- | --- | --- | --- |
| EKS | 可与 pre 共用一个非生产集群（不同 namespace） | 非生产集群 | 生产集群（us-east-1、eu-central-1） |
| ECR | 共用一个仓库，靠 tag 区分（`<sha>-test`） | 同左 | 同左 |
| S3 静态资源桶 | `vevor-web-assets-test` | `vevor-web-assets-pre` | `vevor-web-assets` |
| CloudFront | 独立分发 | 独立分发（配置与生产一致） | 生产分发 |
| Redis | 不需要 | 独立（小规格） | 独立（每个区域一个） |
| Secrets Manager | `vevor-web/test` | `vevor-web/pre` | `vevor-web/prod` |
| 证书 | test 域名 | pre 域名 | 正式域名 |

test、pre 建议在 CloudFront 或 WAF 上限制访问（公司 IP 白名单或基础认证），避免外部访问和爬虫。

## 7. 新增一个配置项

1. 构建时要用（或要给浏览器）→ 加到三个 `env/*.env`。
2. 运行时用 → 加到三个 `deploy/k8s/overlays/*/configmap.env`，以及 `base/configmap.yaml` 的默认值。
3. 是密钥 → 加到三个环境的 Secrets Manager，并在 External Secrets 里同步到 `vevor-web-secret`。
4. 在 `src/config/env.ts` 里统一读取，代码里不要到处写 `process.env.XXX`。
5. 本地开发写到 `.env.local`（不提交）。

## 8. Java 接口地址（`JAVA_API_BASE_URL`）怎么填

同一个 Java 服务通常有两种访问地址，**调用方式都是 HTTP（项目里用 fetch），区别只在走哪条网络**：

```
                       ┌─ 公网域名（例：https://com.order-vevor.com）──▶ 公网 / CDN / WAF ──▶ 负载均衡 ──┐
Node（EKS pod）──fetch──┤                                                                          ├──▶ Java
                       └─ 内网地址（k8s Service / 内网负载均衡）─────────────────────────────────────┘
```

| | 公网域名 | 内网地址 |
| --- | --- | --- |
| 谁在用 | 现在的 Laravel / 浏览器 / App | 同一个 VPC 里的服务 |
| 延迟 | 多绕一圈公网，几十毫秒 | 1～几毫秒 |
| 费用 | 产生公网流量费 | 内网流量 |
| 限流、WAF | 可能被 WAF 当成异常流量限流（所有请求都来自少数几个 pod IP） | 不经过 |
| 安全 | 接口暴露在公网 | 不暴露 |

**建议：Node 服务端调 Java 用内网地址**（`JAVA_API_BASE_URL` 填内网地址）。浏览器不需要直接调 Java：浏览器调本站 `/api/bff/*`，再由 Node 用内网地址调 Java（`README.md` 第 10 节）。

内网地址还没拿到时，test 环境可以先临时填公网域名联调，上 pre / prod 前换成内网地址。需要向 Java 团队 / 运维确认：各环境的内网地址、EKS 到 Java 的网络是否打通（同 VPC、VPC Peering 或 Transit Gateway）、安全组是否放行、是否需要服务间鉴权。

### 8.1 参照现在 PHP 的调用方式

重构后 Node 接替的正是 PHP 的位置（服务端调 Java），所以**PHP 怎么调，Node 就先照着怎么调**，再看是否需要优化：

| 从 PHP 项目里确认 | 在 Node 里对应 |
| --- | --- |
| 每个环境的 Java 地址（PHP 的 .env / config 里 test、pre、prod 各是什么） | `env/<env>.env`、`deploy/k8s/overlays/<env>/configmap.env` 的 `JAVA_API_BASE_URL` |
| 地址是 http 还是 https，是否带路径前缀（如 `/api`） | 同上 |
| 每次请求带的公共请求头 / 参数：appId、签名、token、语言、站点、币种、设备 | `src/lib/request/index.ts`、`auth.ts` 的请求拦截器 |
| 用户登录态怎么传给 Java（cookie 里的 token → 哪个请求头） | `src/lib/request/auth.ts` |
| 返回格式、成功码、错误码 | `src/lib/request/interceptors.ts` 的 `unwrapEnvelope` |
| 超时时间、重试 | `createRequest({ timeout })` |
| 调了哪些接口（按页面列出来） | `src/services/*.ts`（逐个替换 mock） |

**`com.order-vevor.com` 是公网还是内网**：在 PHP 服务器上和自己电脑上分别执行 `nslookup com.order-vevor.com`。

- PHP 服务器上解析到 `10.x` / `172.16–31.x` / `192.168.x`（内网 IP）→ 这个域名本身就是内网域名（Route 53 私有托管区），Node 部署在同一个 VPC（或打通的 VPC）里直接用这个域名即可，不用另找内网地址。
- 两边都解析到公网 IP → PHP 是走公网调 Java，Node 可以先照用，同时向运维申请内网地址（理由见上表）。
