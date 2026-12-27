# 构建与上线完整流程

本文从"代码写完"一直讲到"所有站点稳定运行"，按实际操作顺序排列，每一步都给出命令和检查点。

**多环境**：test / pre / prod 的构建配置、部署目录、发布流程见 `docs/env.md`；本文命令以 prod 为例（镜像 tag `<sha>-prod`，目录 `deploy/k8s/overlays/prod`）。

相关文档：`docs/cdn.md`（CloudFront 完整配置）、`docs/pod.md`（多 pod / EKS 架构）、`docs/alb.md`（ALB 与请求头）、`docs/FLOW.md`（代码流转）。

---

## 目录

0. 总览
1. `pnpm build` 之后还要做什么（直接回答）
2. 一次性准备（只做一次）
3. 环境变量：构建时 vs 运行时
4. 本地构建与验证
5. 提交前检查
6. CI：构建镜像
7. CI：上传静态资源到 S3
8. CI：推送镜像到 ECR
9. 部署到 EKS（滚动发布）
10. 发布后验证（冒烟测试）
11. 缓存刷新
12. 首次上线：从 Laravel 切换到新站
13. 日常发布流程
14. 回滚
15. 完整 GitHub Actions 示例
16. 常见问题
17. 构建目录与缓存（`.next` / `.next-pc` / `.next-m`、PC/M 不分开打包；缓存详见 `docs/cache.md`）

---

## 0. 总览

```
 开发者                          CI（GitHub Actions 等）                                    AWS
 ───────                        ──────────────────────────────────────────────            ─────────────────────────
 写代码
   │ pnpm check（lint/类型/路由/测试）
   │ git push / 合并到 main
   ▼
                                ① 安装依赖 pnpm install --frozen-lockfile
                                ② 检查     pnpm check
                                ③ 构建镜像 docker build（内部执行 pnpm build）
                                     └─ 构建时会请求 Java 预渲染页面
                                ④ 取出静态资源 docker cp → ./static
                                ⑤ 上传 S3   pnpm upload:static ./static  ────────────▶  S3 /_next/static/*
                                ⑥ 推送镜像 docker push  ─────────────────────────────▶  ECR vevor-web:<git sha>
                                ⑦ 发布     kubectl apply -k（先 EU 再 US） ──────────▶  EKS 滚动发布
                                ⑧ 等待     kubectl rollout status（失败自动回滚）
                                ⑨ 冒烟测试 curl 健康检查、PC/M、关键页面
   │
   ▼
 观察监控 30 分钟（错误率、响应时间、转化率）
```

**核心原则**：只构建一次；静态资源先于 pod 上线；任何一步失败都能一条命令回到上一版。

---

## 1. `pnpm build` 之后还要做什么？

`pnpm build`（= `next build`）只负责编译。因为我们用 `output: 'standalone'` + 多 pod + S3，构建完还有 **3 件事**：

| # | 做什么 | 为什么 | 谁来做 |
| --- | --- | --- | --- |
| 1 | 把 `.next/static` 和 `public` 拷进 `.next/standalone` | standalone 只包含服务端代码，不含静态文件，不拷贝页面会缺 JS/CSS | Dockerfile 已经写好（`COPY ... ./.next/static`） |
| 2 | 把 `.next/static` 上传到 S3 | 滚动发布时新旧版本混跑，旧页面要能拿到旧 JS（详见 `docs/pod.md` 2.1） | `pnpm upload:static` |
| 3 | 打 Docker 镜像推到 ECR，再更新 k8s | 所有 pod 用同一份构建产物 | CI |

所以完整命令是：

```bash
pnpm build                                            # 1. 编译（在 Docker 里执行）
pnpm upload:static                                    # 2. 静态资源 → S3（S3_BUCKET=...）
docker build ... && docker push ...                   # 3. 镜像 → ECR
kubectl apply -k deploy/k8s/overlays/prod             # 4. 发布（test / pre 换目录，docs/env.md）
```

PC、M **不分开打包**：只构建一次、一个镜像、静态资源上传一次，两组 pod 用环境变量区分（第 17 节）。开发时的 `.next-pc`、`.next-m` 只是本地临时目录，与打包无关。

实际 CI 里是先 `docker build`（里面会跑 `pnpm build`），再从镜像里把 static 拷出来上传，保证上传的文件和镜像里的**完全是同一次构建**（第 6、7 节）。

### `pnpm build` 产出了什么

```
.next/
├── BUILD_ID                 构建版本号（= GIT_SHA，见 next.config.ts）
├── standalone/              ← 镜像里真正运行的东西
│   ├── server.js            启动入口：node server.js
│   ├── node_modules/        只包含运行需要的依赖（比完整 node_modules 小很多）
│   ├── .next/server/        服务端代码 + 预渲染好的页面 HTML
│   └── package.json
├── static/                  ← 上传 S3 的就是这个目录
│   ├── chunks/              页面 JS（文件名带 hash）
│   ├── css/                 编译后的 scss
│   └── media/               字体（iconfont）等
└── server/、cache/ …        构建中间产物，不需要上传
```

构建日志最后会打印每个路由的渲染方式：

```
Route (app)
┌ ● /pc                         ISR  5m      ← PC 首页（M 是 /m）
├ ● /pc/account                 SSG
├ ƒ /pc/search/[keyword]        SSR（动态）
├ ● /pc/goods/[catId]/[id]      ISR  5m（首次访问时生成）
├ ● /m … （M 同样一份）
└ ƒ /api/bff/user/profile           动态接口
○ 静态  ● 预渲染/ISR  ƒ 动态
```

和每个 page.tsx 顶部注释写的渲染方式对一下，不一致说明哪里用了 `cookies()` / `headers()` 等动态函数，把本该缓存的页面变成了 SSR。

---

## 2. 一次性准备（只做一次）

### 2.1 代码仓库

| 项目 | 操作 |
| --- | --- |
| 固定 pnpm 版本 | 本地执行 `pnpm -v`，在 package.json 加 `"packageManager": "pnpm@<版本号>"`，CI 和 Docker 里的 corepack 会用同一版本。不固定的话，不同 pnpm 版本对 `pnpm-workspace.yaml`（`allowBuilds`）的写法不同，可能报错 |
| 固定 Node 版本 | 已加 `.nvmrc`（22）和 `engines`。本地 `nvm use` |
| 分支保护 | main 分支必须 PR + CI 通过才能合并 |

### 2.2 AWS 资源（每个区域一套：us-east-1、eu-central-1）

| 资源 | 配置要点 |
| --- | --- |
| ECR 仓库 `vevor-web` | 开启镜像扫描；生命周期规则保留最近 50 个镜像 |
| S3 桶 `vevor-web-assets` | 关闭公开访问，只允许 CloudFront（OAC）读取；生命周期规则：`_next/static/` 前缀 30 天后删除；开启版本控制（可选，防误删） |
| EKS 集群 | 节点跨 3 个可用区；装好 AWS Load Balancer Controller、Metrics Server、External Secrets Operator |
| ElastiCache Redis | 与 EKS 同 VPC；多可用区；安全组只放行 EKS 节点 |
| Secrets Manager | `vevor-web/prod`：`NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`、`REVALIDATE_SECRET` |
| ACM 证书 | ALB 用（各区域）、CloudFront 用（必须在 us-east-1） |
| CI 的 IAM 角色 | 用 OIDC 免密登录；权限：ECR push、S3 PutObject（只限该桶）、EKS 访问 |

生成两个密钥（只生成一次，之后所有版本、所有区域共用）：

```bash
openssl rand -base64 32   # NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
openssl rand -hex 32      # REVALIDATE_SECRET（同时告诉 Java 团队，调用 /api/revalidate 时带上）
```

### 2.3 k8s

```bash
# 1. 替换 deploy/k8s/base、deploy/k8s/overlays/<env> 里的占位符：账号 ID、证书 ARN、Redis 地址、Java 网关地址
# 2. 建 Secret（推荐用 External Secrets 从 Secrets Manager 同步；临时可手动）
kubectl create namespace vevor-web
kubectl -n vevor-web create secret generic vevor-web-secret \
  --from-literal=NEXT_SERVER_ACTIONS_ENCRYPTION_KEY='<上面生成的>' \
  --from-literal=REVALIDATE_SECRET='<上面生成的>'
# 3. 首次部署
kubectl apply -k deploy/k8s/overlays/prod
kubectl -n vevor-web get pods,svc,ingress,hpa,pdb
```

Ingress 创建后，`kubectl -n vevor-web get ingress` 里的 ADDRESS 就是 ALB 的域名，配到 CloudFront 源站。

### 2.4 CloudFront

| 配置 | 值 |
| --- | --- |
| 源站 1 | S3 桶（OAC） |
| 源站 2 | ALB 域名（HTTPS only） |
| 行为 `/_next/static/*` | 源站 S3；缓存策略 CachingOptimized；压缩开启 |
| 行为 `/api/*` | 源站 ALB；CachingDisabled；源站请求策略 AllViewer（转发全部头、cookie、query） |
| 默认行为 `/*` | 源站 ALB；关联你们现有的 CloudFront Function（写 `x-header-platform`、`x-header-bot`） |
| 默认行为缓存策略 | Headers：`x-header-platform`；Cookies：无（登录 cookie 不进缓存键）；Query：白名单（**必须包含 `_rsc`**，再加分页、排序等） |
| 默认行为缓存策略 TTL | **Minimum TTL = 0、Default TTL = 0、Maximum TTL ≥ 86400**：让 CloudFront 完全按源站的 `s-maxage` 缓存（每个路由的时间在 `src/config/routes.ts` 的 `cdn` 字段）。Min TTL 大于 0 会把 `none` 的页面也缓存；Max TTL 小于 1800 会把 30 分钟截短 |
| 默认行为源站请求策略 | 转发 `x-header-*`、`User-Agent`、`Host`、全部 cookie |
| 响应头策略 | 加 HSTS（`max-age=31536000; includeSubDomains`） |
| WAF | AWS 托管规则 + Bot Control + 登录接口限流（如 `/api/bff/auth/login` 每 IP 每 5 分钟 100 次） |

**为什么 Query 白名单必须有 `_rsc`**：页面之间用 `<Link>` 跳转时，浏览器请求的是同一个 URL 加 `?_rsc=xxxx`，返回的不是 HTML 而是 React 数据（RSC payload）。`_rsc` 不在缓存键里的话，CDN 会把这份数据当成 HTML 返回给直接打开页面的用户，页面会显示一堆乱码文本。


---

## 3. 环境变量：构建时 vs 运行时

Next.js 有一部分页面在**构建时**就渲染好了（首页、分类、登录、sitemap…），所以有些变量构建时就要有。

| 变量 | 构建时 | 运行时 | 说明 |
| --- | --- | --- | --- |
| `GIT_SHA` | ✅ 必须 | ✅ | 作为 buildId 和 deploymentId；镜像 tag |
| `JAVA_API_BASE_URL` | ✅ 必须 | ✅ 必须 | 构建时预渲染要请求 Java，**CI 必须能访问到 Java 网关** |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | ✅ 必须 | ✅ 必须 | 两处必须相同；构建时用 Docker secret 传，运行时 k8s Secret |
| `SITE_URL` | ✅ | ✅ | sitemap、robots 用 |
| `REVALIDATE_SECRET` | — | ✅ | `/api/revalidate` 鉴权 |
| `REDIS_URL` | — | ✅ | 接入共享缓存后 |
| `USE_MOCK` | 仅本地 | 仅本地 | 生产不要设置 |
| `NEXT_PUBLIC_*` | ✅ | — | 会被打进浏览器 JS，**构建后改了不生效**，必须重新构建；不要放密钥 |

**生产环境不会悄悄使用 mock**：`NODE_ENV=production` 下没配 `JAVA_API_BASE_URL` 又没写 `USE_MOCK=true`，请求会直接报错 `JAVA_API_BASE_URL 未配置`，防止线上展示假数据（`src/config/env.ts`）。

---

## 4. 本地构建与验证

上线前在本地完整跑一遍生产模式，能发现大部分问题。

```bash
# 1. 生产构建（本地没有 Java 时用 mock）
USE_MOCK=true GIT_SHA=local pnpm build

# 2. 组装 standalone（模拟 Dockerfile 做的事）
cp -r .next/static .next/standalone/.next/static
cp -r public .next/standalone/public

# 3. 启动
USE_MOCK=true PORT=3000 node .next/standalone/server.js
```

另开一个终端验证：

```bash
# 健康检查
curl -s localhost:3000/api/health                                   # {"ok":true,"version":"local"}

# PC / M 分流（看响应头 x-platform）
curl -sI localhost:3000/ | grep -i x-platform                        # pc
curl -sI -A "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148" localhost:3000/ | grep -i x-platform   # m
curl -sI -H "x-header-platform: m" localhost:3000/ | grep -i x-platform   # m（模拟 CDN 头）

# 真实格式的商品页、分类页、搜索、404
curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/diesel-heater-c_10321/vevor-diesel-air-heater-diesel-parking-heater-8-kw-dc-12-24v-with-remote-control-p_010918716540   # 200
curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/diesel-heater-c_10321      # 200
curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/s/heater                   # 200
curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/goods/010918716540         # 404（内部路径不能直接访问）
curl -s -o /dev/null -w "%{http_code}\n" -H "x-header-platform: m" localhost:3000/compare   # 404（只有 PC）

# 缓存头：生产模式下按路由表输出（开发模式 pnpm dev 一律 no-store）
curl -sI localhost:3000/ | grep -i cache-control        # s-maxage=300（5m）
curl -sI localhost:3000/login | grep -i cache-control   # s-maxage=1800（30m）

# robots / sitemap
curl -s localhost:3000/robots.txt
curl -s localhost:3000/sitemap.xml | head
```

浏览器里打开 `http://localhost:3000`，用 DevTools 设备模拟切换手机/电脑（切换后刷新），检查：首屏没有 PC→M 的闪烁；Network 里 `/_next/static/*` 都是 200；登录 → `/account` 的 AJAX 请求正常。

也可以直接验证镜像（最接近线上）：

```bash
docker build --build-arg GIT_SHA=local --build-arg USE_MOCK=true -t vevor-web:local .
docker run --rm -p 3000:3000 -e USE_MOCK=true vevor-web:local
```

---

## 5. 提交前检查

```bash
pnpm check
```

等于依次执行：

| 命令 | 检查什么 |
| --- | --- |
| `pnpm lint` | 代码规范；`pc/` 与 `m/` 互相引用、公共目录引用 `pc/`/`m/` 会报错 |
| `pnpm typecheck` | TypeScript 类型 |
| `pnpm check:routes` | 路由表与 `app/`、`pc/pages`、`m/pages` 文件一致 |
| `pnpm check:platform` | CloudFront Function 参考实现与项目的 PC/M 判断一致 |
| `pnpm test` | 单元测试：端识别、路由匹配、请求库（拦截器/超时/取消）、工具函数 |

CI 里同样执行，任何一项失败都不能合并。

---

## 6. CI：构建镜像

```bash
export GIT_SHA=$(git rev-parse --short=12 HEAD)
export IMAGE=123456789012.dkr.ecr.us-east-1.amazonaws.com/vevor-web

# 密钥从 Secrets Manager 取，只在这一步的环境变量里，不写进镜像
export NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=$(aws secretsmanager get-secret-value \
  --secret-id vevor-web/prod --query SecretString --output text | jq -r .NEXT_SERVER_ACTIONS_ENCRYPTION_KEY)

DOCKER_BUILDKIT=1 docker build \
  --build-arg GIT_SHA=$GIT_SHA \
  --build-arg JAVA_API_BASE_URL=https://java-gateway.internal.vevor.com \
  --build-arg SITE_URL=https://www.vevor.com \
  --secret id=next_sa_key,env=NEXT_SERVER_ACTIONS_ENCRYPTION_KEY \
  -t $IMAGE:$GIT_SHA .
```

检查点：

- 构建日志里没有 `⚠ 未传入 next_sa_key`。
- 构建日志的路由表里，各页面的渲染方式符合预期（第 1 节）。
- 构建机能访问 Java 网关（否则预渲染失败，构建报错）。如果 CI 在公司内网之外，需要给 CI 开通到 Java 网关的网络，或在 VPC 内自建 Runner。

**为什么只构建一次**：us-east-1 和 eu-central-1、所有 pod 都用这同一个镜像。不同地方分别构建，buildId 和 JS 文件名会不同，页面会随机报错。

---

## 7. CI：上传静态资源到 S3

**必须在第 9 步发布之前完成。**

```bash
# 从镜像里取出静态资源（保证和镜像里是同一次构建）
id=$(docker create $IMAGE:$GIT_SHA)
docker cp $id:/app/.next/static ./static
docker rm $id

# 上传（只增不删，缓存 1 年）
S3_BUCKET=vevor-web-assets pnpm upload:static ./static
```

`scripts/upload-static.sh` 做了这些事：

1. 检查目录存在、aws cli 已安装。
2. 字体文件（`.woff2`、`.woff`）单独上传，显式指定 `Content-Type`。
3. 其余文件用 `aws s3 sync` 上传，全部设置 `Cache-Control: public,max-age=31536000,immutable`。
4. **不加 `--delete`**：旧版本页面还要用旧 JS，旧文件由 S3 生命周期规则 30 天后自动清理。

先看会上传什么（不真正上传）：

```bash
DRY_RUN=1 S3_BUCKET=vevor-web-assets pnpm upload:static ./static
```

两个区域共用一个 CloudFront 时只需要传一个桶；每个区域各有 CloudFront + S3 时，两个桶都要传。

上传后验证（随便挑一个 chunk）：

```bash
f=$(cd static && find chunks -name "*.js" | head -1)
curl -sI https://www.vevor.com/_next/static/$f | grep -iE "^HTTP|cache-control|x-cache"
# HTTP/2 200
# cache-control: public,max-age=31536000,immutable
```

---

## 8. CI：推送镜像到 ECR

```bash
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin 123456789012.dkr.ecr.us-east-1.amazonaws.com
docker push $IMAGE:$GIT_SHA
```

欧洲集群拉美国区域的镜像会有跨区流量费和延迟，建议开启 ECR 跨区域复制（Replication），推一次自动同步到 eu-central-1。

---

## 9. 部署到 EKS（滚动发布）

```bash
aws eks update-kubeconfig --region eu-central-1 --name vevor-eu   # 先发欧洲（流量较小）

cd deploy/k8s/overlays/prod      # test / pre 换成对应目录
kustomize edit set image vevor-web=$IMAGE:$GIT_SHA-prod
kubectl apply -k .
for d in vevor-web-pc vevor-web-m; do          # 两组 pod（docs/split.md）
  kubectl -n vevor-web rollout status deploy/$d --timeout=10m \
    || { kubectl -n vevor-web rollout undo deploy/vevor-web-pc deploy/vevor-web-m; exit 1; }
done
```

欧洲验证通过（第 10 节）后，同样的命令对 `us-east-1` / `vevor-us` 再执行一次。

发布过程中发生了什么（`docs/pod.md` 6.1）：

```
新 pod 启动 → /api/health 通过 → 注册到 ALB → ALB 健康检查通过 → Ready
      → k8s 下线一个旧 pod：从 ALB 摘除 → preStop 等 15 秒 → 处理完请求后退出
      → 重复，直到全部替换
```

观察发布：

```bash
kubectl -n vevor-web get pods -w                       # 看 pod 替换过程
kubectl -n vevor-web logs deploy/vevor-web-pc --tail=50   # 看日志（M 换成 vevor-web-m）
kubectl -n vevor-web describe pod <pod名>              # pod 起不来时看原因
```

---

## 10. 发布后验证（冒烟测试）

把下面的脚本保存成 CI 的最后一步，失败就自动回滚：

```bash
BASE=https://www.vevor.com
IPHONE="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148"
fail() { echo "✗ $1"; exit 1; }

# 1. 版本：确认流量已经是新版本（绕过 CDN 缓存，直接看 health）
curl -s $BASE/api/health | grep -q "\"$GIT_SHA\"" || fail "版本不对"

# 2. 关键页面 200
for p in / /category /diesel-heater-c_10321 /login /s/heater; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "$BASE$p"); [ "$code" = 200 ] || fail "$p → $code"
done

# 3. PC / M 分流
curl -sI "$BASE/" | grep -qi "x-platform: pc" || fail "PC 判断错误"
curl -sI -A "$IPHONE" "$BASE/" | grep -qi "x-platform: m" || fail "M 判断错误"

# 4. 404 正常
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/goods/1")" = 404 ] || fail "内部路径没有 404"

# 5. 页面引用的 JS 能加载
js=$(curl -s "$BASE/" | grep -oE '/_next/static/[^"]+\.js' | head -1)
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE$js")" = 200 ] || fail "静态资源 404：$js"

echo "✓ 冒烟测试通过"
```

之后人工观察 **30 分钟**：

| 指标 | 看哪里 | 异常信号 |
| --- | --- | --- |
| 5xx 错误率 | CloudFront / ALB 监控 | 比发布前明显上升 |
| 响应时间 P95 | ALB TargetResponseTime | 明显变慢 |
| pod 状态 | `kubectl get pods` | 重启次数增加（OOM、崩溃） |
| 前端错误 | Sentry | 新增错误，尤其是 ChunkLoadError |
| 业务指标 | GA4 / 后台 | 加购、下单量异常下跌 |

---

## 11. 缓存刷新

### 11.1 按需刷新（Java 改价、下架、运营发布首页）

```bash
curl -X POST https://www.vevor.com/api/revalidate \
  -H "content-type: application/json" \
  -H "x-revalidate-secret: $REVALIDATE_SECRET" \
  -d '{"tags":["goods:010918716540","category:10321"]}'
# {"code":0,"message":"ok","data":{"tags":[...],"paths":[],"mode":"immediate"}}
```

| tag | 刷新什么 |
| --- | --- |
| `goods:<id>` | 某个商品详情 |
| `goods:list` | 商品列表（首页、对比页等） |
| `category:<id>` | 某个分类 |
| `category:list` | 分类树 |

`mode` 默认 `immediate`（下一次请求就拿新数据）；不着急的内容传 `"mode":"stale"`（先返回旧缓存，后台更新）。也可以按页面路径刷新：`{"paths":["/"]}`。

**和 Java 团队约定**：数据变更后由 Java 调这个接口，带上对应 tag。tag 规则写在 `src/services/*.ts` 的 `next.tags` 里。

**多 pod**：缓存放在 Redis 后，请求落到任意一个 pod 都对所有 pod 生效。没接 Redis 之前只有收到请求的那个 pod 生效（`docs/pod.md` 2.4）。

### 11.2 CDN 缓存时间（每个路由不同）

每个路由的 CDN 缓存时间写在 `src/config/routes.ts` 的 `cdn` 字段，当前配置：

| 路由 | CDN 缓存 | 原因 |
| --- | --- | --- |
| 首页 `/` | 5 分钟 | 运营频繁调整 |
| 商品详情、分类、搜索 | 5 分钟 | 价格、库存、上下架 |
| 登录、注册、全部分类、个人中心骨架、对比 | 30 分钟 | 几乎不变；个人中心的用户数据走 CSR，不在 HTML 里 |
| 我的 `/me` | 不缓存 | 服务端读登录态，HTML 因人而异 |
| 路由表外的 URL（404） | 1 分钟 | 避免新上线的页面被旧的 404 缓存挡住 |

实现方式：proxy 按路由输出 `Cache-Control: public, max-age=0, s-maxage=<秒>, stale-while-revalidate=60, stale-if-error=86400`。Next.js 发现响应里已经有 `Cache-Control` 就不会再覆盖（页面出错 500 时仍会改成 `no-store`，开发环境一律 `no-store`）。只对 GET / HEAD 设置。

检查某个页面的缓存时间：

```bash
curl -sI https://www.vevor.com/login | grep -iE "cache-control|x-cache|age"
# cache-control: public, max-age=0, s-maxage=1800, stale-while-revalidate=60, stale-if-error=86400
# x-cache: Hit from cloudfront        ← 第二次请求应该是 Hit
# age: 120                            ← 已经在 CDN 缓存了 120 秒
```

**两层缓存的关系**：

```
用户 ──▶ CloudFront（cdn：5m / 30m） ──过期──▶ pod：Next 服务端缓存（页面 revalidate：300 秒等） ──过期──▶ Java
```

两层各自过期，最坏情况下用户看到的数据会旧"CDN 时间 + revalidate 时间"（例如商品页 5 分钟 + 5 分钟）。需要立刻生效时（改价错误、紧急下架）两层都要刷：

1. 调 `/api/revalidate` 刷 Next 缓存（11.1）。
2. 失效 CloudFront：

```bash
aws cloudfront create-invalidation --distribution-id <ID> \
  --paths "/diesel-heater-c_10321/*"
```

**不要**在日常发布时执行 `/*` 全量失效：静态资源文件名带 hash，不需要失效；页面缓存时间短，会自然更新。全量失效会让所有请求瞬间打到源站。

**404 的注意事项**：路由表里有、但数据不存在的页面（比如商品 id 不存在）也会按该路由的时间缓存 404，例如商品页 404 会被 CDN 缓存 5 分钟。新商品上架时由 Java 调 `/api/revalidate` 的同时失效对应 URL；或者在页面上线前不要对外暴露链接。

---

## 12. 首次上线：从 Laravel 切换到新站

按站点逐个切换，每个站点都走一遍下面的流程。顺序建议：**流量小的站点（如 CA）→ EU / DE → UK → US**。

### 12.1 上线前两周

| # | 事项 | 完成标准 |
| --- | --- | --- |
| 1 | URL 对照表 | 爬取现网 sitemap 和近 90 天访问日志里的所有 URL，逐个请求新站：状态码应为 200 或 301。改了格式的旧 URL 写入 301 映射（proxy 统一处理） |
| 2 | SEO 对比 | 同一批 URL 对比新旧站：title、description、canonical、hreflang、H1、结构化数据（JSON-LD）。差异逐条确认 |
| 3 | PC / M 对比 | 同一 URL 分别用桌面 UA、手机 UA 访问新旧站，内容一致；平板归 PC |
| 4 | 功能回归 | 注册、登录、搜索、加购、下单、支付（沙箱）、订单查询、地址、优惠券，两端各走一遍 |
| 5 | 性能 | 压测单 pod 容量，按大促峰值推算 `maxReplicas`；Lighthouse 的 LCP、CLS 不低于现网 |
| 6 | 埋点 | GA4 / 广告像素事件与现网对齐（page_view、view_item、add_to_cart、purchase） |
| 7 | 监控告警 | 5xx、P95、pod 重启、Redis、Java 接口错误率都配好告警 |
| 8 | 回滚演练 | 在 staging 演练一次"CloudFront 切回 Laravel" |
| 9 | 通知 | 客服、运营知道上线时间；切换后用户需要重新登录 |

### 12.2 灰度切流量（CloudFront 持续部署）

CloudFront 的持续部署（Continuous Deployment）可以让一小部分流量走新的分发配置，其余保持不变：

```
           ┌─────────────────────────────────────────────┐
用户 ────▶ │ 主分发（Primary）  源站：Laravel（现网）        │ ── 95% ──▶ Laravel
           │        │                                    │
           │        └── 按权重 ──▶ 预发分发（Staging）      │ ──  5% ──▶ ALB → 新站 pods
           └─────────────────────────────────────────────┘
```

| 阶段 | 新站流量 | 观察时长 | 进入下一阶段的条件 |
| --- | --- | --- | --- |
| 1 | 内部人员（按请求头 `aws-cf-cd-staging: true`） | 1–2 天 | 内部全流程无问题 |
| 2 | 1% | 1 天 | 5xx、P95 与 Laravel 持平；无新增前端错误 |
| 3 | 5% | 1–2 天 | 转化率与对照组无显著差异 |
| 4 | 15%（持续部署权重上限） | 2–3 天 | 同上 |
| 5 | 100%：把新站配置提升（Promote）为主分发 | — | — |

注意：持续部署按请求分配权重，同一用户可以开启"会话粘性"保证一直落在同一边，避免一会儿新站一会儿旧站。

### 12.3 切换当天

1. 冻结：当天不发其他版本，Java 不做接口变更。
2. 确认新站版本、Redis、Java 都健康。
3. Promote 新配置为主分发（或修改源站），记录时间点。
4. 立即执行第 10 节的冒烟测试。
5. 盯监控 2 小时；Search Console 里提交新 sitemap。
6. 之后一周每天看：Search Console 抓取错误、索引量、自然流量。

### 12.4 回切 Laravel

任一情况立即回切：5xx 持续高于 1%、下单失败、支付异常、大面积页面错误。

- 灰度阶段：把持续部署权重改为 0。
- 已经 Promote：把 CloudFront 默认行为的源站改回 Laravel。

Laravel 至少保留到**所有站点稳定运行 4 周**之后再下线。

---

## 13. 日常发布流程

上线稳定后的每一次发布：

```
需求开发 → PR（CI：pnpm check）→ Code Review → 合并 main
  → CI 自动：构建镜像 → 上传 S3 → 推 ECR → 发布 staging → 冒烟测试
  → 测试同学在 staging 验收
  → 手动审批 → 发布 EU → 冒烟测试 → 发布 US → 冒烟测试
  → 观察 30 分钟
```

| 规则 | 说明 |
| --- | --- |
| 发布窗口 | 工作日上午（各站点的流量低谷）；周五下午、节假日前、大促前 3 天不发 |
| 环境 | dev → staging → prod，staging 与 prod 用**同一个镜像**，只是 ConfigMap 不同 |
| 发布单 | 写明：改动内容、影响页面、是否需要 Java 同步发布、是否需要刷新缓存、回滚方式 |
| 配合 Java | 需要新接口时，Java 先发布（向后兼容），前端后发布 |

---

## 14. 回滚

> PC、M 是两个 Deployment（`vevor-web-pc`、`vevor-web-m`，见 `docs/split.md`），下面命令以 PC 为例，M 把名字换成 `vevor-web-m`，或两个都写：`rollout undo deploy/vevor-web-pc deploy/vevor-web-m`。

| 场景 | 操作 | 生效时间 |
| --- | --- | --- |
| 新版本有 bug | `kubectl -n vevor-web rollout undo deploy/vevor-web-pc` | 1–3 分钟（滚动替换） |
| 回到指定版本 | `kubectl -n vevor-web rollout history deploy/vevor-web-pc` 查看，`rollout undo --to-revision=<n>` | 同上 |
| 配置错误（ConfigMap） | 改回 ConfigMap，`kubectl -n vevor-web rollout restart deploy/vevor-web-pc` | 同上 |
| 首次上线期间新站整体有问题 | CloudFront 切回 Laravel（12.4） | CloudFront 配置传播约几分钟 |

回滚不需要处理静态资源：S3 里旧版本的 JS 都还在（只增不删）。回滚后如果页面数据不对，再调一次 `/api/revalidate`。

---

## 15. 完整 GitHub Actions 示例

```yaml
name: release
on:
  push: { branches: [main] }

concurrency: { group: release, cancel-in-progress: false }   # 同一时间只允许一个发布

env:
  AWS_REGION: us-east-1
  IMAGE: 123456789012.dkr.ecr.us-east-1.amazonaws.com/vevor-web

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version-file: .nvmrc, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm check

  build:
    needs: check
    runs-on: [self-hosted, vpc]          # 需要能访问 Java 网关（构建时预渲染）
    permissions: { id-token: write, contents: read }
    outputs: { sha: '${{ steps.sha.outputs.sha }}' }
    steps:
      - uses: actions/checkout@v4
      - id: sha
        run: echo "sha=$(git rev-parse --short=12 HEAD)" >> "$GITHUB_OUTPUT"
      - uses: aws-actions/configure-aws-credentials@v4
        with: { role-to-assume: 'arn:aws:iam::123456789012:role/vevor-web-ci', aws-region: '${{ env.AWS_REGION }}' }
      - uses: aws-actions/amazon-ecr-login@v2
      - name: 读取密钥
        run: |
          s=$(aws secretsmanager get-secret-value --secret-id vevor-web/prod --query SecretString --output text)
          echo "::add-mask::$(echo $s | jq -r .NEXT_SERVER_ACTIONS_ENCRYPTION_KEY)"
          echo "NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=$(echo $s | jq -r .NEXT_SERVER_ACTIONS_ENCRYPTION_KEY)" >> "$GITHUB_ENV"
      - name: 构建镜像
        run: |
          DOCKER_BUILDKIT=1 docker build \
            --build-arg GIT_SHA=${{ steps.sha.outputs.sha }} \
            --build-arg JAVA_API_BASE_URL=${{ vars.JAVA_API_BASE_URL }} \
            --build-arg SITE_URL=https://www.vevor.com \
            --secret id=next_sa_key,env=NEXT_SERVER_ACTIONS_ENCRYPTION_KEY \
            -t $IMAGE:${{ steps.sha.outputs.sha }} .
      - name: 上传静态资源到 S3（必须在发布之前）
        run: |
          id=$(docker create $IMAGE:${{ steps.sha.outputs.sha }})
          docker cp $id:/app/.next/static ./static && docker rm $id
          S3_BUCKET=vevor-web-assets bash scripts/upload-static.sh ./static
      - run: docker push $IMAGE:${{ steps.sha.outputs.sha }}

  deploy:
    needs: build
    runs-on: ubuntu-latest
    strategy:
      max-parallel: 1                    # 一个区域一个区域地发
      matrix:
        include:
          - { region: eu-central-1, cluster: vevor-eu, base: 'https://www.vevor.de' }
          - { region: us-east-1, cluster: vevor-us, base: 'https://www.vevor.com' }
    environment: production              # 在 GitHub 里配置"需要审批"
    permissions: { id-token: write, contents: read }
    steps:
      - uses: actions/checkout@v4
      - uses: aws-actions/configure-aws-credentials@v4
        with: { role-to-assume: 'arn:aws:iam::123456789012:role/vevor-web-ci', aws-region: '${{ matrix.region }}' }
      - run: aws eks update-kubeconfig --name ${{ matrix.cluster }}
      - name: 滚动发布
        run: |
          cd deploy/k8s/overlays/prod      # test / pre 换成对应目录
          kustomize edit set image vevor-web=$IMAGE:${{ needs.build.outputs.sha }}-prod
          kubectl apply -k .
          for d in vevor-web-pc vevor-web-m; do          # 两组 pod（docs/split.md）
            kubectl -n vevor-web rollout status deploy/$d --timeout=10m \
              || { kubectl -n vevor-web rollout undo deploy/vevor-web-pc deploy/vevor-web-m; exit 1; }
          done
      - name: 冒烟测试（失败自动回滚）
        env: { BASE: '${{ matrix.base }}', GIT_SHA: '${{ needs.build.outputs.sha }}' }
        run: bash scripts/smoke-test.sh || { kubectl -n vevor-web rollout undo deploy/vevor-web-pc deploy/vevor-web-m; exit 1; }
```

第 10 节的冒烟测试脚本保存为 `scripts/smoke-test.sh`（读取 `BASE`、`GIT_SHA` 环境变量）。

---

## 16. 常见问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `docker build` 时 `ERR_PNPM_IGNORED_BUILDS` | 没拷贝 `pnpm-workspace.yaml`，或 pnpm 版本不一致 | Dockerfile 已拷贝；在 package.json 固定 `packageManager` |
| 构建时报 `fetch failed` / `JAVA_API_BASE_URL 未配置` | 构建时预渲染要请求 Java，构建机访问不到 | 构建机开通 Java 网络；本地用 `USE_MOCK=true` |
| 构建日志出现 `⚠ 未传入 next_sa_key` | 没传 Docker secret | 检查 `--secret id=next_sa_key,...` |
| 线上 `Failed to find Server Action` | 构建时和运行时密钥不同，或不同 pod 不同 | 两处用同一个 `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` |
| 发布后部分用户白屏，控制台 ChunkLoadError | 静态资源没上传或上传晚了；或 S3 用了 `--delete` | 检查 CI 顺序；不要 `--delete` |
| 本该 ISR 的页面构建日志显示 ƒ（动态） | 页面或它调用的 services 里用了 `cookies()`/`headers()`/`authHttp` | 用户相关数据改为 CSR（`apis/` + `hooks/`） |
| 改了 `NEXT_PUBLIC_*` 没生效 | 这类变量构建时打进 JS 了 | 重新构建 |
| 手机用户看到 PC 页 | CDN 缓存键没带 `x-header-platform`；或 CloudFront Function 没关联到默认行为 | 检查 CloudFront 配置（2.4） |
| 页面跳转后显示一堆乱码文本 | CDN 缓存键的 Query 白名单没有 `_rsc`，把 React 数据当 HTML 返回了 | 缓存策略 Query 白名单加 `_rsc`（2.4） |
| 路由配了 30 分钟，CDN 实际缓存时间不对 | CloudFront 缓存策略的 Min / Max TTL 把 `s-maxage` 截断了 | Min TTL 0、Max TTL ≥ 86400（2.4） |
| 个性化页面被 CDN 缓存了 | 路由 `cdn` 没写 `'none'`，或 CloudFront Min TTL 大于 0 | 改路由表；Min TTL 设为 0 |
| `/api/revalidate` 返回 401 | 密钥不一致或没配置 `REVALIDATE_SECRET` | 检查 k8s Secret 与 Java 侧配置 |
| 刷新缓存后部分用户还是旧数据 | CloudFront 缓存未过期；或未接 Redis 只刷了一个 pod | 等 s-maxage 过期或手动失效；接 Redis |
| 同一页面不同时候刷新内容不同 / revalidate 只部分生效 | 多 pod 各自一份 Next 缓存，`REDIS_CACHE` 没开 | `docs/cache.md` |
| 发布时零星 502 | 缺 readiness gate 或 preStop | `docs/pod.md` 6.1 |

---

## 17. 构建目录与缓存

### 17.1 `.next`、`.next-pc`、`.next-m` 分别是什么

| 目录 | 谁生成 | 用途 | 要不要 |
| --- | --- | --- | --- |
| `.next-pc` | `pnpm dev` / `pnpm dev:pc` | PC 开发进程的临时编译结果 | 只是本地开发缓存，随时可删，不提交 git、不打包 |
| `.next-m` | `pnpm dev` / `pnpm dev:m` | M 开发进程的临时编译结果 | 同上 |
| `.next` | `pnpm build`（以及 `pnpm dev:all`） | **生产构建产物**，Docker 镜像里运行的就是它 | 要。只是不提交 git，由 CI 构建时生成 |

开发时两个 `next dev` 进程不能共用一个目录（会抢锁），所以各用一个；**生产构建只有一份 `.next`**（`next.config.ts` 的 `distDir` 只在开发时被 `NEXT_DIST_DIR` 改掉）。三个目录都在 `.gitignore` 里；本地遇到奇怪的缓存问题时 `rm -rf .next .next-pc .next-m` 即可。

### 17.2 打包上传怎么区分 PC 和 M？——不区分

```
pnpm build（一次）
  └ .next/
     ├ standalone/           服务端代码，包含 app/pc 和 app/m 两套页面
     ├ server/app/pc/…       PC 预渲染好的页面（SSG / ISR 首次生成）
     ├ server/app/m/…        M 预渲染好的页面
     └ static/               JS、CSS、字体：PC 和 M 的文件都在这里，文件名带 hash，互不冲突
         │
         ├─▶ 一个 Docker 镜像 vevor-web:<git sha>  ──▶ app_pc 的 pod（APP_PLATFORM=pc）
         │                                       └─▶ app_m 的 pod（APP_PLATFORM=m）
         └─▶ 上传一次 S3（/_next/static/*）        PC、M 共用
```

- **镜像只打一个**：PC、M 的 pod 用同一个镜像，只是环境变量 `APP_PLATFORM` 不同（`docs/split.md`）。app_pc 的 pod 虽然也带着 M 的页面代码，但永远不会用到。
- **静态资源只传一次**：`pnpm upload:static` 上传整个 `.next/static`，里面同时有 PC 和 M 的 JS / CSS；页面 HTML 里引用的是带 hash 的文件名，PC 页面只会加载 PC 的 CSS，M 只加载 M 的。
- 不要为 PC、M 分别 `pnpm build`：两次构建的 buildId 和文件名会不同，两组 pod 版本对不上。

### 17.3 缓存

页面缓存、数据缓存、多 pod 的问题、Redis 缓存处理器、开关 `REDIS_CACHE`、刷新与排查，全部在 **`docs/cache.md`**。发布时只需要确认：

- [ ] pre / prod 的 `configmap.env` 里 `REDIS_CACHE=on` 且 `REDIS_URL` 正确；`/api/health` 返回 `"cache":"redis"`
- [ ] 镜像里有 `cache-handler.mjs`、`cache-handler/core.mjs`、`node_modules/redis`
- [ ] 镜像里 `/app/.next` 对运行用户可写（Dockerfile 已 `--chown=app:app`）
- [ ] 发版不需要刷 CDN、不需要刷 Redis（页面缓存按版本自动隔离）
