# 多 pod 部署（AWS EKS）

本文说明 vevor-web 怎么在 AWS EKS 上以多 pod 方式部署，包括每一步为什么这样做。k8s 清单在 `deploy/k8s/`，Dockerfile 在项目根目录。

## 名词解释

| 名词 | 是什么 | 在本项目里做什么 |
| --- | --- | --- |
| **CloudFront** | AWS 的 CDN，全球边缘节点 | 用户的请求先到这里；缓存页面和静态资源；按路径分流到 S3 或 ALB |
| **WAF** | Web 应用防火墙，挂在 CloudFront 上 | 拦截攻击、恶意爬虫、限流 |
| **S3** | AWS 的对象存储（存文件的地方） | 存 `/_next/static/*` 下的 JS、CSS、字体 |
| **ALB**（详见 `docs/alb.md`） | Application Load Balancer，AWS 的七层负载均衡器（按 HTTP 请求转发） | 接收 CloudFront 转来的页面请求，平均分给后面的多个 pod；定期做健康检查，把不健康的 pod 踢掉。相当于自建机房里的 Nginx 反向代理 + 负载均衡 |
| **EKS** | AWS 托管的 Kubernetes（k8s）集群 | 运行、调度、扩缩容我们的容器 |
| **pod** | k8s 里最小的运行单位，可以理解为"一个运行中的容器实例" | 每个 pod 里跑一个 `node server.js`（Next.js 服务）；多 pod = 同时跑多份 |
| **Deployment** | k8s 对象，描述"要跑几个 pod、用哪个镜像、怎么升级" | `deploy/k8s/base/deployment-*.yaml` |
| **Service** | k8s 对象，给一组 pod 一个固定的内部访问地址 | `deploy/k8s/base/service-*.yaml` |
| **Ingress** | k8s 对象，描述"外部流量怎么进来" | `deploy/k8s/base/ingress.yaml`，AWS Load Balancer Controller 看到它会自动创建 ALB |
| **AWS Load Balancer Controller** | 装在 EKS 里的组件 | 把 Ingress 翻译成真实的 ALB，并把 pod IP 注册到 ALB 目标组 |
| **目标组（Target Group）** | ALB 后端服务器的列表 | 里面是每个 pod 的 IP，pod 增减时自动更新 |
| **HPA** | Horizontal Pod Autoscaler，水平自动扩缩容 | CPU 高了自动加 pod，低了减 pod |
| **PDB** | PodDisruptionBudget | 节点升级、回收时，限制同时被关掉的 pod 数量 |
| **ECR** | AWS 的 Docker 镜像仓库 | 存 `vevor-web:<git sha>` 镜像 |
| **ElastiCache Redis** | AWS 托管的 Redis | 多个 pod 共享 Next.js 页面缓存 |
| **Secrets Manager** | AWS 托管的密钥存储 | 存加密密钥等敏感配置 |
| **AZ** | Availability Zone，可用区（同一区域内独立的机房） | pod 分散到 3 个 AZ，一个机房故障网站不挂 |
| **Region** | 区域（如 us-east-1 弗吉尼亚、eu-central-1 法兰克福） | 美洲站点和欧洲站点各部署一套 |

一个请求的路径：**用户 → CloudFront →（静态资源）S3 /（页面、接口）ALB → 某一个 pod → Java API**。

---

> **PC / M 拆分部署**：现在是同一个镜像的两个 Deployment（`vevor-web-pc`、`vevor-web-m`），ALB 按请求头 `x-header-platform` 分流，详见 `docs/split.md`。下文的 "pod" 对两组都适用；命令以 PC 为例。

## 1. 整体架构

```
                          用户（vevor.com / vevor.de / …）
                                     │
                                     ▼
 ┌─────────────────────────────────────────────────────────────────────────┐
 │ CloudFront + WAF                                                        │
 │                                                                         │
 │  行为（Behavior）                 源站              缓存                   │
 │  /_next/static/*   ───────────▶  S3 桶            1 年，immutable         │
 │  /api/*            ───────────▶  ALB              不缓存                  │
 │  /* （页面）        ───────────▶  ALB              按源站 Cache-Control    │
 │                                                                         │
 │  CloudFront Function：按 cookie + UA 算出 x-header-platform: pc | m            │
 │  页面缓存键：Host + x-header-platform + 白名单 query                             │
 └───────────────────────┬─────────────────────────────────┬───────────────┘
                         │                                 │
                         ▼                                 ▼
               ┌──────────────────┐            ┌──────────────────────────┐
               │ S3：静态资源       │            │ ALB（AWS Load Balancer    │
               │ 所有版本只增不删    │            │ Controller 创建）          │
               └──────────────────┘            └────────────┬─────────────┘
                                                            │ target-type: ip
                       ┌────────────────────┬───────────────┼────────────────┐
                       ▼                    ▼               ▼                ▼
                  ┌─────────┐          ┌─────────┐     ┌─────────┐      ┌─────────┐
                  │ pod 1   │          │ pod 2   │     │ pod 3   │  …   │ pod N   │
                  │ AZ-a    │          │ AZ-b    │     │ AZ-c    │      │         │
                  └────┬────┘          └────┬────┘     └────┬────┘      └────┬────┘
                       └──────────┬─────────┴───────────────┴────────────────┘
                                  │
                 ┌────────────────┼──────────────────┐
                 ▼                ▼                  ▼
        ElastiCache Redis    Java API 网关      Secrets Manager
        （共享页面缓存）                         （密钥 → k8s Secret）
```

us-east-1（US / CA）和 eu-central-1（EU / DE / UK）各一套完全相同的结构，用同一个镜像、同一套清单，只是 ConfigMap 不同。

---

## 2. 多 pod 为什么要特别处理

Next.js 进程本身是无状态的，可以随便加 pod，但有 4 样东西默认存在**单个 pod 本地**，不处理就会出问题：

| # | 默认存放 | 多 pod 会出什么问题 | 解决 |
| --- | --- | --- | --- |
| 1 | 每个镜像里的 `.next/static`（JS/CSS） | 滚动发布时，用户拿到旧版 HTML，去请求旧版 JS，请求落到新 pod 上 → 404 → 白屏或点击无反应 | 静态资源上传 S3，只增不删；配 `deploymentId` |
| 2 | buildId、chunk 文件名 | 不同 pod 各自构建，文件名对不上，页面随机报错 | CI 只构建一次，所有 pod 用同一个镜像 |
| 3 | Server Actions 加密密钥 | 密钥不同时，表单提交报 `Failed to find Server Action` | 所有 pod 注入同一个 `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` |
| 4 | ISR 页面缓存（pod 内存 + 磁盘） | 同一商品不同 pod 返回不同版本；Java 通知刷新缓存时只有一个 pod 生效 | 缓存放 Redis，关闭 pod 本地缓存 |

下面逐个说明。

### 2.1 静态资源上传 S3

滚动发布时新旧 pod 会同时存在几分钟：

```
 t0  用户打开页面，拿到 v1 的 HTML，里面引用 /_next/static/chunks/abc-v1.js
 t1  v1 的 pod 被替换成 v2
 t2  用户点击，浏览器加载 abc-v1.js → 请求落到 v2 pod → v2 镜像里没有这个文件 → 404
```

做法：CI 构建完成后把 `.next/static` 同步到 S3，**只增不删**（`aws s3 sync` 不加 `--delete`），由 S3 生命周期规则清理 30 天以前的旧文件。CloudFront 把 `/_next/static/*` 指向 S3，所以无论用户拿的是哪个版本的 HTML，对应的 JS 都还在。

同时 `next.config.ts` 里设置了 `deploymentId = GIT_SHA`：用户在页面里点链接跳转时，如果 Next 发现服务端已经换了版本，会自动整页刷新，拿到新版本的 HTML。

同一个域名按路径分流到 S3，所以**不需要**配置 `assetPrefix`。镜像里仍保留一份 static，作为兜底和本地测试用。

### 2.2 只构建一次

```
git push → CI：pnpm build（GIT_SHA=abc123）→ 镜像 vevor-web:abc123 → 推 ECR
                                          → 静态资源 → S3
                         k8s 所有 pod 都拉 vevor-web:abc123
```

不要在容器启动时执行 `next build`，也不要让不同区域各自构建。us-east-1 和 eu-central-1 用同一个镜像 tag。

### 2.3 Server Actions 密钥

```bash
# 生成一次，存进 AWS Secrets Manager，所有 pod、所有版本、所有区域共用
openssl rand -base64 32
```

通过 k8s Secret `vevor-web-secret` 注入环境变量 `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`。注意：这个变量在**构建时**也要提供（CI 里从 Secrets Manager 读取后传给 `pnpm build`），否则构建时会随机生成一个。

### 2.4 共享缓存（Redis）

```
                       不处理                                   接 Redis 后
 pod1 缓存：商品价格 $129（旧）                       所有 pod ──读写──▶ Redis（唯一一份缓存）
 pod2 缓存：商品价格 $99（新）
 Java 调 /api/revalidate → 只落到 pod2               任意 pod 收到失效请求 → 改 Redis → 全部生效
```

做法：

1. 建一个 ElastiCache Redis（集群模式关闭即可，开启多可用区）。
2. 接入共享缓存处理器。推荐直接用社区维护的库（如 `@fortedigital/nextjs-cache-handler`，接入前先确认支持当前的 Next 16 版本），在 `next.config.ts` 里打开：

   ```ts
   cacheHandler: require.resolve('./cache-handler.mjs'),
   cacheMaxMemorySize: 0, // 关闭 pod 本地内存缓存，只用 Redis
   ```

3. Redis 挂了不能让网站挂：缓存处理器要配置连接超时和降级（读不到就当没缓存，直接渲染）。

当前骨架里这两行是注释状态，接入 Redis 时再打开。在那之前，单 pod 或少量 pod 可以先跑，只是会有上面说的缓存不一致问题。

---

## 3. 前置准备（一次性）

| 项目 | 说明 |
| --- | --- |
| EKS 集群 | 每个区域一个，节点跨 3 个可用区 |
| AWS Load Balancer Controller | Ingress 靠它创建 ALB，必须先装 |
| External Secrets Operator（推荐） | 把 Secrets Manager 的密钥自动同步成 k8s Secret |
| Metrics Server | HPA 按 CPU 扩缩容需要 |
| ECR 仓库 | `vevor-web` |
| S3 桶 | `vevor-web-assets`，生命周期规则：`_next/static/` 前缀 30 天后删除 |
| ElastiCache Redis | 与 EKS 同 VPC，安全组只放行 EKS 节点 |
| ACM 证书 | ALB 用（区域内），CloudFront 用（us-east-1） |
| CloudFront 分发 | 三个行为见第 1 节；源站 ALB 只接受 CloudFront 流量 |
| Secrets Manager | `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` 等 |

ALB 安全组入站规则只放行 CloudFront 托管前缀列表 `com.amazonaws.global.cloudfront.origin-facing`，防止绕过 CDN 直接访问 ALB。

---

## 4. 镜像

`Dockerfile` 是三阶段构建：装依赖 → `pnpm build` → 只把 `.next/standalone`、`.next/static`、`public` 复制进最终镜像。standalone 模式只包含运行需要的文件，镜像通常在 150–250 MB。

```bash
docker build --build-arg GIT_SHA=$(git rev-parse --short HEAD) -t vevor-web:local .
docker run -p 3000:3000 vevor-web:local
curl localhost:3000/api/health   # {"ok":true,"version":"abc123"}
```

---

## 5. CI/CD 流程

```
 ┌────────┐   ┌──────────────┐   ┌──────────┐   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
 │ 代码检查 │ → │ 构建镜像       │ → │ 推 ECR    │ → │ 静态资源 → S3  │ → │ 更新 k8s 镜像  │ → │ 等待发布完成    │
 │ lint    │   │ GIT_SHA 作 tag │   │          │   │ （必须在发布前）│   │ 滚动发布       │   │ 失败自动回滚    │
 │ check:  │   │              │   │          │   │              │   │              │   │              │
 │ routes  │   │              │   │          │   │              │   │              │   │              │
 └────────┘   └──────────────┘   └──────────┘   └──────────────┘   └──────────────┘   └──────────────┘
```

GitHub Actions 示例（按你们的 CI 平台改写）：

```yaml
name: deploy
on: { push: { branches: [main] } }

jobs:
  deploy:
    runs-on: ubuntu-latest
    permissions: { id-token: write, contents: read }
    env:
      GIT_SHA: ${{ github.sha }}
      IMAGE: 123456789012.dkr.ecr.us-east-1.amazonaws.com/vevor-web
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint && pnpm typecheck && pnpm check:routes

      - uses: aws-actions/configure-aws-credentials@v4
        with: { role-to-assume: arn:aws:iam::123456789012:role/ci-deploy, aws-region: us-east-1 }
      - uses: aws-actions/amazon-ecr-login@v2

      # 1. 构建镜像（只构建一次）
      - run: docker build --build-arg GIT_SHA=$GIT_SHA -t $IMAGE:$GIT_SHA .
      - run: docker push $IMAGE:$GIT_SHA

      # 2. 从镜像里取出静态资源上传 S3（必须在新 pod 接流量之前完成）
      - run: |
          id=$(docker create $IMAGE:$GIT_SHA)
          docker cp $id:/app/.next/static ./static
          docker rm $id
          aws s3 sync ./static s3://vevor-web-assets/_next/static \
            --cache-control "public,max-age=31536000,immutable"

      # 3. 滚动发布
      - run: aws eks update-kubeconfig --name vevor-us
      - run: |
          cd deploy/k8s/overlays/prod      # test / pre 换成对应目录
          kustomize edit set image vevor-web=$IMAGE:$GIT_SHA-prod
          kubectl apply -k .
          for d in vevor-web-pc vevor-web-m; do          # 两组 pod（docs/split.md）
            kubectl -n vevor-web rollout status deploy/$d --timeout=10m \
              || { kubectl -n vevor-web rollout undo deploy/vevor-web-pc deploy/vevor-web-m; exit 1; }
          done
```

两个区域：同一个镜像，第 3 步对两个集群各执行一次（先 eu-central-1 小流量区域，再 us-east-1）。

---

## 6. k8s 清单说明（`deploy/k8s/base/`，各环境差异在 `overlays/`，见 `docs/env.md`）

| 文件 | 作用 | 关键配置 |
| --- | --- | --- |
| `namespace.yaml` | 命名空间 | 标签 `elbv2.k8s.aws/pod-readiness-gate-inject: enabled` |
| `configmap.yaml` | 非敏感配置 | `JAVA_API_BASE_URL`、`REDIS_URL` |
| `deployment-pc.yaml`、`deployment-m.yaml` | pod 模板（APP_PLATFORM 不同） | 滚动策略、探针、preStop、资源、跨可用区 |
| `service-pc.yaml`、`service-m.yaml` | ClusterIP，3000 端口 | — |
| `ingress.yaml` | 创建 ALB；`x-header-platform=m` → M 目标组，其余 → PC | `target-type: ip`、健康检查 `/api/health` |
| `hpa-pc.yaml`、`hpa-m.yaml` | 自动扩缩容（两组各自） | 3–30 个 pod，CPU 60% |
| `pdb-pc.yaml`、`pdb-m.yaml` | 节点维护时最多同时驱逐 1 个 pod | — |

部署前要替换的占位符：AWS 账号 ID、证书 ARN、Redis 地址、Java 网关地址。

### 6.1 零停机滚动发布

一次发布中，一个 pod 的生命周期：

```
新 pod
  启动 → readinessProbe /api/health 通过
       → 注册到 ALB 目标组 → ALB 健康检查通过
       → readiness gate 变绿，pod 才算 Ready（namespace 标签开启）
       → k8s 才开始下线一个旧 pod

旧 pod
  收到下线 → 从 Service / ALB 目标组摘除（同时开始）
          → preStop: sleep 15   ← 这 15 秒里 ALB 完成摘除，不再有新请求进来
          → 发 SIGTERM，处理完手上的请求后退出
          → 超过 terminationGracePeriodSeconds(40s) 强制杀掉
```

`maxUnavailable: 0` + `maxSurge: 25%`：先加新 pod，再减旧 pod，发布过程中可用 pod 数不会低于当前值。

缺少 readiness gate 或 preStop 中的任何一个，每次发布都会出现少量 502。

### 6.2 资源与扩缩容

| 配置 | 值 | 原因 |
| --- | --- | --- |
| CPU request | 500m | 调度和 HPA 计算的基准 |
| CPU limit | 不设 | Node 单线程，CPU 被限流会导致响应时间抖动 |
| 内存 request / limit | 1Gi / 2Gi | SSR 渲染吃内存 |
| `--max-old-space-size` | 1536 | 约为内存 limit 的 75%，留空间给堆外内存，避免被 OOMKill |
| 最少 pod | 3 | 每个可用区至少 1 个 |
| 扩容阈值 | CPU 60% | 给突发流量留余量 |
| 缩容稳定窗口 | 300 秒 | 防止大促流量一抖就缩 |

上线前要压测：用 k6 或 JMeter 按真实流量比例（商品页、首页、搜索）压单个 pod，找到 CPU 60% 时的 QPS，再推算大促需要的最大 pod 数，调整 `maxReplicas`。

### 6.3 健康检查

`GET /api/health` 返回 `{ ok: true, version }`。它只检查进程是否活着，**不检查** Java、Redis：依赖挂了时如果 pod 也报不健康，k8s 会把所有 pod 都重启，问题会变得更严重。

---

## 7. CloudFront 配置要点

| 项目 | 设置 |
| --- | --- |
| `/_next/static/*` | 源站 S3（OAC 访问），缓存 1 年，压缩开启 |
| `/api/*` | 源站 ALB，CachingDisabled，转发全部 cookie 和 query |
| 默认（页面） | 源站 ALB；缓存策略见下 |
| CloudFront Function | `deploy/cloudfront/platform-function.js` 关联默认行为的 viewer request，写入 `x-header-platform`（详见 `docs/alb.md` 第 5 节） |
| 页面缓存键 | `Host`、`x-header-platform`、白名单 query |
| 不要做 | 把完整 `User-Agent` 放进缓存键（取值太多，命中率会很低） |
| 源站请求策略 | 转发登录 cookie（如 `vv_token`）到源站，但**不放进缓存键** |
| TTL | 遵循源站 `Cache-Control`（ISR 页面 Next 会输出 `s-maxage`） |

注意：带登录 cookie 的个性化页面（`/me`）由 Next 输出 `private, no-store`，CloudFront 不会缓存。

---

## 8. 上线检查清单

- [ ] Secrets Manager 里有 `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`，k8s 里有 `vevor-web-secret`
- [ ] CI 构建时传入了同一个密钥和 `GIT_SHA`
- [ ] S3 静态资源同步在 `kubectl apply` 之前
- [ ] S3 生命周期规则已配置（不要用 `--delete`）
- [ ] CloudFront 三个行为、缓存键正确；ALB 只放行 CloudFront
- [ ] namespace 有 readiness gate 标签
- [ ] Redis 缓存处理器已接入，`cacheMaxMemorySize: 0`
- [ ] HPA、PDB 生效：`kubectl -n vevor-web get hpa,pdb`
- [ ] 压测完成，`maxReplicas` 够大促用
- [ ] 回滚演练过一次

---

## 9. 回滚

```bash
kubectl -n vevor-web rollout history deploy/vevor-web-pc
kubectl -n vevor-web rollout undo deploy/vevor-web-pc            # 回到上一个版本
kubectl -n vevor-web rollout undo deploy/vevor-web-pc --to-revision=12
```

因为 S3 里旧版本静态资源都还在，回滚后不会出现 JS 404。

---

## 10. 常见问题排查

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 发布时偶发白屏，控制台 chunk 404 | 静态资源没上传 S3，或上传晚于发布 | 检查 CI 顺序、CloudFront `/_next/static/*` 行为 |
| `Failed to find Server Action` | 各 pod / 构建时密钥不一致 | 检查 `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` |
| 同一页面刷新几次内容不一样 | ISR 缓存没走 Redis | 接入 cacheHandler，`cacheMaxMemorySize: 0` |
| 改价后部分用户还看到旧价 | 只有一个 pod 收到失效请求；或 CDN 还在缓存期 | 接 Redis；页面 `s-maxage` 调短 |
| 发布时少量 502 | 缺 readiness gate 或 preStop | 见 6.1 |
| 手机看到 PC 页面 | CloudFront Function 没关联，或缓存键没带 `x-header-platform` | 见第 7 节、`docs/alb.md` |
| 响应时间忽快忽慢 | 设置了 CPU limit 被限流 | 去掉 CPU limit |
| pod 被 OOMKilled | 内存 limit 小或 `max-old-space-size` 太大 | 两者保持约 75% 比例 |
