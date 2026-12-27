# 容量评估：日 50 万、高峰 100 万访问扛得住吗

## 1. 结论

**扛得住，而且余量很大。** 按下面的估算，高峰日的峰值时段，真正到达 Node 的流量在 PC、M 各一个 pod 以内就能处理；当前最少 3 + 3 个 pod，有约 10 倍余量，自动扩容上限（30 + 40）还有约 100 倍。

**真正需要关注的不是 Node，而是：**

1. **Java（和它后面的 ES、数据库）**：浏览器里实时请求的接口（库存、个人中心、搜索联想）不走缓存，会直接压到 Java。
2. **突发流量**（大促开始那一分钟）：自动扩容要 1–3 分钟才能跟上，需要提前扩好。
3. **缓存是否按设计生效**：CDN 命中率、Next 缓存命中率一旦掉下来，压力会成倍上升。

以下数字是**估算**，上线前必须压测确认（第 6 节）。

---

## 2. 先把"访问"换算成每秒请求

假设"访问"指**页面浏览量 PV**（如果指访客数 UV，按每人 4 个页面，下面的数字乘 4，结论不变）。

| 项目 | 平时 | 高峰日 | 说明 |
| --- | --- | --- | --- |
| 每天 PV | 50 万 | 100 万 | |
| 全天平均 | 6 PV/秒 | 12 PV/秒 | ÷ 86400 |
| 最忙的一小时（约占全天 10%） | 14 PV/秒 | 28 PV/秒 | 电商流量集中在晚上 |
| 峰值分钟（再 ×3） | 42 PV/秒 | **约 85 → 按 100 PV/秒设计** | |
| 大促开场突发（×10，持续几分钟） | — | **300 PV/秒** | 压力测试的目标 |
| 爬虫额外流量 | +30%～50% | | Google、比价网站等 |

**设计目标：常规峰值 100 PV/秒；压测目标 300 PV/秒（加上爬虫约 420）。**

## 3. 一个页面浏览会产生哪些请求，各落在哪

| 请求 | 每个 PV 约 | 落在哪 | 到 Node 吗 |
| --- | --- | --- | --- |
| HTML | 1 | CloudFront 缓存（5 / 30 分钟） | 只有未命中的回源（按 80% 命中率估，约 20%） |
| JS / CSS / 字体 | 10–30 个 | S3 + CloudFront，浏览器缓存 1 年 | **不到** |
| 图片 | 若干 | 图片 CDN | **不到** |
| BFF 接口（库存、联想词、个人中心…） | 约 2 | `/api/*` 不缓存 | **全部到** → 大部分再到 Java |
| GTM、vcr.js、广告像素 | 若干 | 第三方 | 不到 |

## 4. 高峰时到达各层的量（按 100 PV/秒 × 1.4 爬虫 = 140 PV/秒）

```
140 HTML/秒 ──▶ CloudFront（命中 80%）──▶ 28 次/秒 回源到 pod
                                           │
                                           ├ Next 整页缓存命中（Redis，按 90%） ≈ 25 次/秒：读缓存直接返回
                                           └ 未命中 / 过期 / SSR（搜索、/me） ≈ 3–10 次/秒：React 渲染
                                                    └ 渲染时调 Java：数据缓存命中的不调；实际 ≈ 5–20 次/秒

280 BFF/秒 ────────────────────────────────▶ pod ──▶ Java ≈ 250 次/秒（库存、联想词、个人中心，都不缓存）
```

### 单个 pod 能处理多少（1 vCPU，经验值，需压测确认）

| 请求类型 | 单 pod 约 | 高峰需要 |
| --- | --- | --- |
| 返回缓存的页面（从 Redis 读、解压、返回） | 300–500 次/秒 | 25 次/秒 → 0.1 个 pod |
| 渲染页面（含调 Java） | 30–80 次/秒 | 3–10 次/秒 → 0.2 个 pod |
| BFF 接口（转发 Java，主要是等待） | 500–1000 次/秒 | 280 次/秒 → 0.5 个 pod |

**合计不到 1 个 pod**（PC、M 两组流量分摊，各自更少）。

| 场景 | 需要的 pod（PC + M） | 现有 | 结论 |
| --- | --- | --- | --- |
| 常规峰值 100 PV/秒 | < 1 + 1 | 最少 3 + 3 | ✅ 约 10 倍余量 |
| 大促突发 300 PV/秒 | 约 2 + 2 | 最少 3 + 3，上限 30 + 40 | ✅ 不扩容也能顶住 |
| 极端：CDN 完全失效（所有 HTML 回源） | 约 2 + 2（依赖 Redis 命中） | 同上 | ✅ |
| 极端：CDN 失效 + Redis 失效（每个页面都渲染） | 约 8–15 + 8–15 | 自动扩容可到 30 + 40 | ⚠️ Node 能扩上去，但 **Java 会先扛不住** |

### 其他组件

| 组件 | 高峰负载 | 能力 | 结论 |
| --- | --- | --- | --- |
| CloudFront | 140 HTML/秒 + 静态资源 | 几乎无上限 | ✅ |
| ALB | 约 300 次/秒 | 自动扩展，数万次/秒 | ✅ |
| Redis（ElastiCache） | 每次回源 1–3 次读写，< 500 次/秒 | 单节点 10 万次/秒以上 | ✅ |
| **Java** | **约 250–300 次/秒**（大促 ×3 ≈ 900） | 取决于 Java 和 ES / 数据库 | ⚠️ **需要 Java 团队按这个量压测** |

## 5. 需要做的事

### 上线前

| # | 事项 | 原因 |
| --- | --- | --- |
| 1 | **压测**（第 6 节） | 用真实数据替换上面的估算 |
| 2 | **和 Java 团队对齐容量**：常规 300 次/秒、大促 1000 次/秒，接口超时 < 1 秒 | Java 是第一个瓶颈 |
| 3 | **库存接口加短缓存**：`/api/bff/goods/stock` 不是个人数据，可以在 CDN 或数据缓存上缓存 10–30 秒 | BFF 里调用量最大的接口之一，缓存后 Java 压力可降一半以上 |
| 4 | 搜索联想词：前端已防抖 200ms + 取消重复请求；可再加 CDN 短缓存（热门前缀命中率高） | 减少 Java / ES 查询 |
| 5 | WAF 限流：单 IP 每 5 分钟上限、Bot Control | 爬虫可能占 30%～50%，恶意抓取能把 Java 打满 |
| 6 | Redis 开启（`REDIS_CACHE=on`） | 多 pod 下 Next 缓存命中率的前提（`docs/cache.md`） |

### 大促前

- **提前扩容**：大促开始前 30 分钟把 `minReplicas` 调高（例如 10 + 10），结束后调回。可以用 k8s 定时扩缩容（CronJob 改 HPA）或手动执行：

  ```bash
  kubectl -n vevor-web patch hpa vevor-web-m -p '{"spec":{"minReplicas":10}}'
  ```

- **缓存预热**：活动页、主推商品提前访问一遍，让 Redis 和 CDN 里先有缓存。
- **大促期间不发版**：页面缓存按版本隔离，发版后所有页面要重新渲染一遍。
- Java、Redis、ES 同步扩容。

### 日常监控（告警阈值建议）

| 指标 | 告警 | 看哪里 |
| --- | --- | --- |
| CloudFront 缓存命中率 | < 70% | CloudFront |
| `x-nextjs-cache: HIT` 比例 / 渲染次数 | 命中率 < 80% | 日志 / 压测 |
| ALB 5xx 比例 | > 0.5% | ALB（目标组 PC、M 分开） |
| ALB 响应时间 P95 | > 1 秒 | ALB |
| pod CPU | 持续 > 70%（HPA 扩容阈值 60%） | CloudWatch / Prometheus |
| pod 重启次数 | 10 分钟内 > 0 | k8s |
| 调 Java 慢请求 / 失败 | `upstream.slow`、`upstream.fail` 明显增加 | Kibana（`docs/logging.md`） |
| Redis 内存使用率 | > 80% | ElastiCache |

日志量估算：每个 PV 约 2 条 BFF 访问日志，加上告警类日志，每天约 100–250 万条、每条约 400 字节 → **每天约 1–3GB**（ES 容量规划用）。

## 6. 压测方法

工具：k6（脚本写成 JS，团队容易上手）或 JMeter。在 **pre 环境**压（配置和生产一致），提前通知 Java 团队。

### 场景（按真实流量比例）

| 场景 | 比例 | 请求 |
| --- | --- | --- |
| 商品详情 | 50% | 页面 + 库存接口 |
| 首页 | 15% | 页面 |
| 分类列表 | 15% | 页面 |
| 搜索 | 10% | 页面 + 2–3 次联想词 |
| 个人中心 / 购物车 | 10% | 页面 + 3–4 次 BFF 接口 |

PC、M 按真实比例分配 UA（或设置 `x-header-platform`）。商品 id 从一个较大的列表里随机取，避免全部命中缓存。

### 分三轮

| 轮次 | 怎么压 | 看什么 |
| --- | --- | --- |
| 1. 单 pod 极限 | 绕过 CDN，直接压一个 pod，逐步加压到 CPU 80% | 单 pod 的每秒请求数（替换第 4 节的估算）、内存是否稳定 |
| 2. 无 CDN 全链路 | 绕过 CDN 压 ALB，到 300 PV/秒 × 1.4 | HPA 是否按时扩容、P95、Java 是否先出问题 |
| 3. 带 CDN 真实链路 | 经过 CloudFront 压到 300 PV/秒以上，持续 30 分钟 | 端到端 P95、CDN 命中率、Redis、Java、错误率 |

```js
// k6 示例：商品详情 + 库存
import http from 'k6/http'
import { check, sleep } from 'k6'

export const options = {
  stages: [
    { duration: '5m', target: 100 },   // 5 分钟加到 100 个虚拟用户
    { duration: '20m', target: 300 },
    { duration: '5m', target: 0 },
  ],
  thresholds: { http_req_failed: ['rate<0.005'], http_req_duration: ['p(95)<1000'] },
}

const BASE = __ENV.BASE || 'https://www-pre.vevor.com'
const IDS = JSON.parse(open('./goods-ids.json'))   // [{ path: '/diesel-heater-c_10321/…-p_0109…', id: '0109…' }, …]

export default function () {
  const g = IDS[Math.floor(Math.random() * IDS.length)]
  const ua = Math.random() < 0.6 ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148' : 'Mozilla/5.0 (Macintosh) Chrome/131'
  const page = http.get(`${BASE}${g.path}`, { headers: { 'User-Agent': ua } })
  check(page, { 'page 200': (r) => r.status === 200 })
  http.get(`${BASE}/api/bff/goods/stock?id=${g.id}`, { headers: { 'User-Agent': ua } })
  sleep(1 + Math.random() * 3)   // 模拟用户停留
}
```

压测结果写回本文第 4 节，并据此调整 HPA 的 `minReplicas` / `maxReplicas`（`deploy/k8s/overlays/prod/kustomization.yaml`）和 pod 资源。
