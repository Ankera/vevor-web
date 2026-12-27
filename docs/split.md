# PC / M 拆分部署（app_pc、app_m）

## 1. 问题

原来一个进程同时渲染 PC 和 M。担心：PC 出问题，M 也跟着不能访问。

## 2. 结论：可以，而且不需要拆代码

**同一份代码、同一个镜像，启动时用环境变量 `APP_PLATFORM` 区分，部署成两组 pod：**

```
                         一次构建 → 一个镜像 vevor-web:<git sha>
                                 │
               ┌─────────────────┴─────────────────┐
               ▼                                   ▼
     app_pc（Deployment vevor-web-pc）     app_m（Deployment vevor-web-m）
     APP_PLATFORM=pc                       APP_PLATFORM=m
     只渲染 PC                              只渲染 M
     自己的 pod 数、HPA、PDB                 自己的 pod 数、HPA、PDB
```

不拆成两个仓库或两次构建，原因：

- 路由表、取数、SEO、请求库、BFF 接口只有一份，不会再变回"两个项目"。
- 只构建一次，两组 pod 的静态资源完全一致，S3 上传一次即可。
- 一个镜像，回滚也是一条命令。

## 3. 流量怎么分到两组 pod

```
用户
  │
  ▼
CloudFront Function：按 UA 写入 x-header-platform: pc | m
  │
  ▼
ALB（一个）
  ├─ 规则 1：请求头 x-header-platform = m  ──▶  目标组 vevor-web-m  ──▶ app_m pods
  └─ 默认规则                              ──▶  目标组 vevor-web-pc ──▶ app_pc pods
```

ALB 的规则**可以**按请求头选择目标组（它不能做的是"按条件新增请求头"，这一步由 CloudFront Function 完成，见 `docs/alb.md`）。

配置在 `deploy/k8s/base/ingress.yaml`：

```yaml
alb.ingress.kubernetes.io/conditions.vevor-web-m: >-
  [{"field":"http-header","httpHeaderConfig":{"httpHeaderName":"x-header-platform","values":["m"]}}]
```

**`/api/*` 也要分开**：CloudFront 的 `/api/*` 行为也要关联同一个 CloudFront Function（它只写请求头，不影响接口），这样手机端发出的 BFF 请求会进 app_m，PC 的进 app_pc，两端的接口流量也互不影响。没关联的话，`/api/*` 不带 `x-header-platform`，全部落到 app_pc。

## 4. 项目里的实现

| 文件 | 改动 |
| --- | --- |
| `src/lib/platform.ts` | `appPlatform()` 读 `APP_PLATFORM`；`detectPlatform()` 第一优先级：设置了就固定返回这一端，不再看请求头和 UA |
| `src/app/api/health/route.ts` | 返回 `platform: 'pc' \| 'm' \| 'all'`，方便确认 pod 身份 |
| `package.json` | `dev:pc`、`dev:m`、`start:pc`、`start:m` |
| `deploy/k8s/base/` | `deployment-pc/m.yaml`、`service-pc/m.yaml`、`hpa-pc/m.yaml`、`pdb-pc/m.yaml`；ingress 按请求头分流 |

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 同时启动两个进程：PC http://localhost:3001、M http://localhost:3002（`scripts/dev.mjs`，输出带 `[pc]` / `[m]` 前缀，一个退出另一个也退出） |
| `pnpm dev:pc` | 只跑 PC，3001，不管浏览器 UA 都渲染 PC |
| `pnpm dev:m` | 只跑 M，3002，电脑浏览器直接看 M 版，不用切设备模拟 |
| `pnpm dev:all` | 一个进程两端都服务，按 UA 判断，3000 |

两个开发进程各用各的构建目录（`NEXT_DIST_DIR=.next-pc` / `.next-m`，`next.config.ts` 的 `distDir`），否则会抢同一个 `.next` 报锁冲突。生产构建不受影响，仍是 `.next`。本地两个端口共用 localhost 的 cookie，登录状态两边通用。
| `pnpm start:pc` / `start:m` | 生产构建后分别启动（`pnpm build` 之后） |

线上不用这些命令：k8s 的两个 Deployment 用同一个镜像，各自设置环境变量 `APP_PLATFORM`。

## 5. 拆开后能隔离什么、不能隔离什么

| 风险 | 拆分前 | 拆分后 |
| --- | --- | --- |
| PC 流量暴涨（如 PC 大促活动）把 pod 打满 | M 一起变慢 | 只影响 app_pc；两边各自 HPA 扩容 |
| PC 页面内存泄漏、渲染卡死导致 pod 重启 | M 一起受影响 | 只重启 app_pc 的 pod |
| 只改了 M 的页面，发布有 bug | 两端都有风险 | 可以**先发 app_m**（或先发 app_pc）观察，再发另一组 |
| 资源配比 | 只能按总量配 | 按两端各自的流量配置 pod 数和资源 |
| **公共代码**（路由、请求库、`components/`）有 bug | 两端都挂 | **两端仍然都挂**（同一份代码） |
| Java、Redis、CloudFront、ALB 故障 | 两端都挂 | **两端仍然都挂**（共用依赖） |

所以拆分解决的是"**资源和流量互相影响**"，不解决"公共代码或公共依赖出错"。后者靠测试（`pnpm check`）、灰度发布、回滚来保证。

## 6. 发布

```bash
cd deploy/k8s/overlays/prod      # test / pre 换成对应目录
kustomize edit set image vevor-web=$IMAGE:$GIT_SHA-prod
kubectl apply -k .                                   # 两个 Deployment 一起更新

# 想先发一端：只更新一个 Deployment 的镜像
kubectl -n vevor-web set image deploy/vevor-web-m web=$IMAGE:$GIT_SHA
kubectl -n vevor-web rollout status deploy/vevor-web-m
# 观察没问题后
kubectl -n vevor-web set image deploy/vevor-web-pc web=$IMAGE:$GIT_SHA
```

注意：两组 pod 版本不一致的时间不要太长。CloudFront 缓存的页面和 S3 上的静态资源都按版本隔离，短时间不一致没问题；但 BFF 接口如果有不兼容的改动，要等两组都发完。

## 7. 应急：一组 pod 全部挂了

ALB 不会自动把 M 的请求转给 PC 的 pod。如果 app_m 整组不可用、短时间无法恢复：

```bash
# 1. 让 app_pc 两端都服务：去掉 APP_PLATFORM，进程会读 x-header-platform 判断端
kubectl -n vevor-web set env deploy/vevor-web-pc APP_PLATFORM-
# 2. 去掉 ingress 里 M 的规则（或者把 M 规则的目标改成 vevor-web-pc），所有流量进 app_pc
kubectl -n vevor-web edit ingress vevor-web
# 3. 给 app_pc 扩容，承接两端流量
kubectl -n vevor-web scale deploy/vevor-web-pc --replicas=20
```

这能成立，正是因为两组 pod 是同一个镜像、同一份代码。

## 8. 监控

两组 pod 分开看：pod 数、CPU、内存、重启次数、ALB 目标组的 5xx 和响应时间（目标组 vevor-web-pc / vevor-web-m）。告警也按组配置。
