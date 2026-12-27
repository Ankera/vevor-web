# ALB 是什么

## 1. 一句话

**ALB（Application Load Balancer，应用负载均衡器）是 AWS 托管的"Nginx 反向代理 + 负载均衡"。** 它接收 HTTP/HTTPS 请求，按规则转发给后面的一组服务器（在我们这里是多个 pod），并且自动把挂掉的服务器踢出去。

如果你熟悉以前的部署方式，可以这样对照：

| 以前（自建机房） | 现在（AWS） |
| --- | --- |
| Nginx `upstream { server 10.0.0.1; server 10.0.0.2; }` | ALB 目标组（Target Group），里面是每个 pod 的 IP |
| Nginx `location /api { proxy_pass ... }` | ALB 监听器规则（Listener Rule） |
| Nginx 配 SSL 证书 | ALB 挂 ACM 证书，HTTPS 在 ALB 上解密 |
| 自己写脚本检测服务器是否存活 | ALB 健康检查（每隔几秒访问 `/api/health`） |
| 加机器要改 Nginx 配置再 reload | pod 增减时 ALB 目标组自动更新，不用改任何配置 |

"Application" 指的是它工作在第七层（HTTP 层），能看懂 URL、Host、请求头、cookie。AWS 还有一种 NLB（Network Load Balancer），工作在第四层（TCP 层），只看 IP 和端口，看不懂 HTTP。网站用 ALB。

---

## 2. 在整条链路里的位置

```
用户浏览器
   │  https://www.vevor.com/diesel-heater-c_10321/xxx-p_0109…
   ▼
CloudFront（CDN）          全球节点；缓存；算出 x-header-platform；/_next/static/* 直接走 S3
   │  缓存没命中才往后走
   ▼
ALB（负载均衡）             在 us-east-1 区域；HTTPS 终止；健康检查；选一个健康的 pod
   │
   ├──▶ pod 1（10.0.1.23:3000）   AZ-a
   ├──▶ pod 2（10.0.2.45:3000）   AZ-b
   └──▶ pod 3（10.0.3.67:3000）   AZ-c
             │
             ▼
         Java API
```

CloudFront 和 ALB 的分工：CloudFront 离用户近，负责**缓存和边缘逻辑**；ALB 离 pod 近，负责**把请求分给健康的 pod**。ALB 没有缓存功能。

---

## 3. ALB 的组成

```
ALB
 └─ 监听器 Listener（HTTPS:443，挂 ACM 证书）
      └─ 规则 Rules（按顺序匹配，第一个命中的生效）
           ├─ 条件：Host = www.vevor.com，Path = /*
           └─ 动作：转发到目标组 ──▶ 目标组 Target Group
                                       ├─ 10.0.1.23:3000  healthy
                                       ├─ 10.0.2.45:3000  healthy
                                       └─ 10.0.3.67:3000  draining（正在下线）
                                       健康检查：GET /api/health，每 15 秒，连续 2 次成功算健康
```

| 组件 | 说明 |
| --- | --- |
| **监听器（Listener）** | 监听哪个端口和协议，例如 HTTPS 443 |
| **规则（Rule）** | 条件 + 动作。条件可以是 Host、路径、HTTP 头、query、请求方法、来源 IP；动作可以是转发、重定向、返回固定内容 |
| **目标组（Target Group）** | 一组后端（pod IP + 端口）；负责健康检查和摘除 |
| **健康检查** | 定期请求一个地址，失败的目标不再分配流量 |
| **注销延迟（Deregistration delay）** | 目标下线时，等正在处理的请求完成再彻底移除（我们配了 10 秒） |

---

## 4. 我们的 ALB 是怎么创建的

**不需要在 AWS 控制台手动建。** EKS 集群里装了 AWS Load Balancer Controller，它会读取 k8s 的 Ingress 配置，自动创建和维护 ALB：

```
deploy/k8s/base/ingress.yaml  ──(kubectl apply)──▶  AWS Load Balancer Controller  ──▶  创建 ALB / 监听器 / 目标组
deploy/k8s/base/deployment-*.yaml  pod 增减  ─────────────────────────────────────▶  自动更新目标组里的 IP
```

`ingress.yaml` 里每个注解的意思：

| 注解 | 值 | 含义 |
| --- | --- | --- |
| `alb.ingress.kubernetes.io/scheme` | `internet-facing` | 有公网地址（CloudFront 要能访问到它）；安全组只放行 CloudFront |
| `alb.ingress.kubernetes.io/target-type` | `ip` | 直接把请求发到 pod IP，少一跳 NodePort 转发 |
| `alb.ingress.kubernetes.io/listen-ports` | `[{"HTTPS":443}]` | 只开 HTTPS |
| `alb.ingress.kubernetes.io/certificate-arn` | ACM 证书 | HTTPS 证书 |
| `alb.ingress.kubernetes.io/healthcheck-path` | `/api/health` | 健康检查地址 |
| `alb.ingress.kubernetes.io/target-group-attributes` | `deregistration_delay.timeout_seconds=10` | pod 下线时等 10 秒 |

namespace 上的标签 `elbv2.k8s.aws/pod-readiness-gate-inject: enabled` 让新 pod 在 ALB 健康检查通过之后才算 Ready，这是滚动发布不出 502 的关键之一（详见 `docs/pod.md` 6.1）。

---

## 5. ALB 能不能根据 User-Agent 加一个 `x-header-platform` 头？

### 结论：ALB 能**读** UA，但不能根据 UA **加**请求头。这件事放在 CloudFront Function 里做，项目已经支持。

ALB 规则的条件可以匹配 User-Agent，例如 `User-Agent = *iPhone*`，但动作只有"转发到哪个目标组 / 重定向 / 返回固定内容"，没有"给请求加一个自定义头再转发"。（ALB 的 header modification 功能只能改响应头、重命名 TLS 相关请求头，不能按条件插入任意请求头。）

所以 ALB 按 UA 分流的典型用法，是**把 PC 和 M 转发到两个不同的目标组**。我们现在也这样拆分部署了（app_pc / app_m），但条件用的是 CloudFront Function 算好的 `x-header-platform`，而不是 UA，见 `docs/split.md`。

### 我们的做法：CloudFront Function 算好 `x-header-platform`

线上已经有一个 CloudFront Function 在写请求头，项目直接读取：

| 请求头 | 取值 | 项目里怎么用 |
| --- | --- | --- |
| `x-header-platform` | `pc` / `m`，默认 `pc` | `detectPlatform()` 第一优先级，决定渲染哪一端 |
| `x-header-bot` | `true` | `readEdge(headers).bot`：只用于日志、限流、统计；**不要**据此给爬虫渲染不同内容（会被搜索引擎判定为伪装/作弊），也**不要**放进缓存键 |
| 其他 `x-header-*` | — | `readEdge(headers).raw` 里都能拿到；新增的头在 `src/lib/edge.ts` 的 `EDGE_HEADERS` 登记 |

所有 CDN 头的名称和解析集中在 `src/lib/edge.ts`，`detectPlatform(req.headers, cookie)` 接收整个 headers 对象，不需要逐个传。

```
用户请求
   │
   ▼
CloudFront Function（viewer request，deploy/cloudfront/platform-function.js）
   │  1. 看 User-Agent：手机 → m；平板、电脑 → pc
   │  2. 写入请求头 x-header-platform: pc | m（覆盖客户端自带的同名头，防伪造）
   ▼
CloudFront 缓存（缓存键 = Host + x-header-platform + 白名单 query）
   │  没命中
   ▼
ALB ──▶ pod
   │
   ▼
src/proxy.ts → detectPlatform()：先读 x-header-platform，有就直接用
```

为什么放在 CloudFront 而不是 ALB 后面再算：

1. **缓存命中率高**：缓存键只多了一个 `x-header-platform`，只有 pc / m 两个值。如果用 `User-Agent` 做缓存键，UA 有成千上万种写法，几乎每个请求都是缓存未命中。
2. **判断只做一次**：CDN 算好，CDN 缓存和项目渲染用的是同一个结论，不会出现"CDN 按手机缓存、项目按电脑渲染"的错位。
3. **CloudFront Function 很便宜**：运行在边缘节点，亚毫秒级，费用远低于 Lambda@Edge。

### 项目里怎么用

不需要改代码，已经接好：

```ts
// src/lib/platform.ts —— detectPlatform(req.headers) 识别优先级
// 1. x-header-platform 头（线上由 CloudFront Function 写入，值 pc / m，大小写都行，PC 也可以）
// 2. CloudFront-Is-Mobile-Viewer / CloudFront-Is-Tablet-Viewer
// 3. User-Agent 正则（本地开发没有 CDN 时走这里）
```

本地想模拟线上效果：

```bash
curl -sI -H "x-header-platform: m"  http://localhost:3000/ | grep -i x-platform   # → m
curl -sI -H "x-header-platform: PC" http://localhost:3000/ | grep -i x-platform   # → pc
```

CloudFront Function 和 `src/lib/platform.ts` 里各有一份 UA 正则（CloudFront Function 不能引用项目代码），改了任何一边都要执行：

```bash
pnpm check:platform   # 用 iPhone、iPad、安卓手机/平板、Googlebot 等 UA 对比两边结果
```

### 部署 CloudFront Function

1. CloudFront 控制台 → Functions → Create function，运行时选 `cloudfront-js-2.0`，粘贴 `deploy/cloudfront/platform-function.js`，发布（Publish）。
2. 分发（Distribution）→ 行为（Behaviors）→ 默认行为 `/*` → Function associations → Viewer request 选这个函数。`/_next/static/*` 和 `/api/*` 不需要关联。
3. 缓存策略（Cache policy）：Headers 加 `x-header-platform`；Cookies 不放进缓存键。
4. 源站请求策略（Origin request policy）：转发 `x-header-platform`、`User-Agent`、登录 cookie。

### 安全

`x-header-platform` 只决定"渲染 PC 还是 M 版"，不涉及权限，就算被伪造也只是看到另一端页面。即便如此仍然做了两层防护：CloudFront Function 总是覆盖客户端传来的同名头；ALB 安全组只放行 CloudFront 的 IP 段，没法绕过 CDN 直接带假头访问 ALB。

---

## 6. 安全组：ALB 只接受 CloudFront 的流量

```
入站规则
  类型 HTTPS 443   来源：托管前缀列表 com.amazonaws.global.cloudfront.origin-facing
  （其他全部拒绝）
```

可以再加一层：CloudFront 给源站请求加一个自定义密钥头（如 `x-origin-verify: <随机串>`），ALB 规则只有带这个头的请求才转发，其余返回 403。

---

## 7. 常见错误码

| 状态码 | 谁返回的 | 常见原因 |
| --- | --- | --- |
| **502 Bad Gateway** | ALB | pod 正在关闭时还收到请求；pod 返回了不合法的响应。检查 preStop、readiness gate |
| **503 Service Unavailable** | ALB | 目标组里没有健康的 pod（全部没起来或健康检查都失败）。看 `kubectl get pods` 和 `/api/health` |
| **504 Gateway Timeout** | ALB | pod 处理超过 ALB 空闲超时（默认 60 秒）。通常是 Java 接口慢，检查请求超时设置 |
| **460** | ALB | 客户端在 ALB 返回前就断开了，一般是用户关了页面，可以忽略 |

排查顺序：CloudFront 日志 → ALB 访问日志（建议开启，存 S3）→ pod 日志 `kubectl -n vevor-web logs deploy/vevor-web-pc`（M 为 `vevor-web-m`）。

---

## 8. 费用

ALB 按"小时 + LCU（负载容量单位，综合新建连接数、活跃连接数、流量、规则数）"计费。一个区域一个 ALB 即可承载所有站点（用 Host 规则区分域名），不需要每个站点一个。大部分页面请求被 CloudFront 缓存挡住，到达 ALB 的流量只占一小部分。
