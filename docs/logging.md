# 日志方案

## 1. 结论

**Java 已经在用 Elasticsearch（ES），Node 的日志也进同一套 ES，在同一个 Kibana 里查。** 用同一个 `requestId` 把"浏览器 → CDN → Node → Java"串起来，一个 id 查到整条链路。

```
pod（Node 进程）
  └ stdout：每行一条 JSON（src/lib/logger.ts）
       │
       ▼
Fluent Bit（EKS 上每个节点一个，DaemonSet）
  读取容器 stdout → 解析 JSON → 补充 k8s 信息（namespace、pod、node）
       │
       ▼
Elasticsearch（和 Java 同一个集群，索引 vevor-web-<env>-YYYY.MM.DD）
       │
       ▼
Kibana：查询、看板、告警
```

为什么这样选：

| 方案 | 结论 |
| --- | --- |
| **ES + Kibana（选）** | Java 已经在用，运维、权限、查询方式统一；Node 和 Java 日志放一起，按 requestId 一次查完 |
| CloudWatch Logs | AWS 原生、零运维，但和 Java 的 ES 分开，排查要两边来回查；可作为 ES 故障时的备份 |
| Grafana Loki | 成本低，但团队要再学一套，没必要 |
| 应用里直接写 ES（不经过 Fluent Bit） | 不推荐：ES 慢或挂了会拖慢、拖垮页面；日志应该只写 stdout，由采集器异步发送 |

**应用只负责往 stdout 写 JSON**，怎么收集、存哪里由基础设施决定。以后换存储（ES / OpenSearch / CloudWatch）不用改代码。

## 2. 要记哪些日志

| 日志 `msg` | 在哪里打 | 级别 | 字段 | 用途 |
| --- | --- | --- | --- | --- |
| `bff.access` | `src/lib/bff.ts`（每个 BFF 接口自动） | info；慢请求 warn；5xx error | method、path、status、ms | 我们自己接口的访问量、耗时、错误率 |
| `bff.exception` | 同上 | error | path、err | BFF 里未预期的异常 |
| `upstream.ok` | `src/lib/request/interceptors.ts`（调 Java 自动） | debug（默认不输出，量太大） | target、method、url、status、ms、javaRequestId | 需要时把 `LOG_LEVEL` 调到 debug |
| `upstream.slow` | 同上 | warn | 同上 | 调 Java 超过 `LOG_SLOW_MS`（默认 1000ms） |
| `upstream.fail` | 同上 | 4xx 记 warn，5xx / 超时 / 网络错误记 error | 同上 + code、err | Java 出错、超时 |
| `request.error` | `src/instrumentation.ts`（Next 的 `onRequestError`） | error | requestId、method、path、route、routeType（render / route / action / proxy）、err | 页面渲染、接口、proxy 里所有未捕获的异常 |
| `server.start` | `src/instrumentation.ts` | info | node、pid | pod 启动、重启 |
| `cache.mode` / `cache.fail` | `cache-handler.mjs` | info / error（每分钟最多一条） | mode、reason、op | 缓存用 Redis 还是内存；Redis 故障 |

页面请求的访问日志（谁访问了哪个页面、状态码、耗时）**不在 Node 里打**：量最大，且 CloudFront、ALB 的访问日志已经有了（开启后存 S3，可以导入 ES 或用 Athena 查）。Node 只记"出问题"和"我们自己的接口"。

## 3. 每条日志长什么样

生产环境（一行一条，这里为了好看换行了）：

```json
{
  "@timestamp": "2026-12-27T08:15:30.123Z",
  "level": "warn",
  "msg": "upstream.slow",
  "service": "vevor-web",
  "env": "prod",
  "platform": "m",
  "version": "a1b2c3d4e5f6",
  "requestId": "6f1c…",
  "target": "java-auth",
  "method": "GET",
  "url": "/user/orders",
  "status": 200,
  "ms": 1840,
  "javaRequestId": "6f1c…"
}
```

| 字段 | 说明 |
| --- | --- |
| `@timestamp` | ES / Kibana 默认的时间字段 |
| `level` | debug / info / warn / error |
| `msg` | 事件名，固定的英文点分格式（`bff.access`），方便按事件聚合；不要把变量拼进 msg |
| `service`、`env`、`platform`、`version` | 自动带上：哪个服务、哪个环境（test / pre / prod）、PC 还是 M、哪个版本。**发版后错误变多，按 version 一筛就知道是不是新版本引起的** |
| `requestId` | 一次请求的 id（第 4 节） |
| `err` | `name`、`message`、`status`、`code`、`stack` |

开发环境（`pnpm dev`）输出易读的单行文本：

```
08:15:30.123 WARN  upstream.slow {"env":"local","platform":"m","target":"java","url":"/goods/1","ms":1840}
```

## 4. requestId：把一次请求串起来

```
浏览器请求
  → CloudFront（x-amz-cf-id）
  → proxy.ts：取 x-request-id / x-amz-cf-id，没有就生成；写进请求头传下去，并在响应头 x-request-id 返回给浏览器
  → BFF 接口：bff() 读取 requestId，放进日志上下文（AsyncLocalStorage）
       → 这次请求里的所有日志自动带 requestId
       → 调 Java 时请求头 X-Request-Id 用同一个值
  → Java：用 X-Request-Id 打日志（需要和 Java 团队约定）
```

排查时：用户或测试同学从浏览器 DevTools 里复制响应头 `x-request-id` → Kibana 搜 `requestId: "6f1c…"` → 同时看到 Node 和 Java 的日志。

**可缓存请求的例外**：Next 把请求头算进数据缓存的 key（只排除 `traceparent`、`tracestate`），随机的 `X-Request-Id` 会让缓存失效。所以可缓存的请求改用 W3C 标准头 `traceparent: 00-<requestId 的 32 位十六进制>-<span>-01` 传递，不缓存的请求（BFF、带登录态）仍用 `X-Request-Id`。

**需要和 Java 团队约定**：同时识别 `X-Request-Id` 和 `traceparent`（Java 的 OpenTelemetry / Elastic APM / Spring Sleuth 一般已支持 traceparent）；Java 收到 `X-Request-Id` 时在它的日志里记成同一个字段名（建议统一叫 `requestId`），没有时自己生成。这样同一个 ES 里两边可以直接关联。

**已知限制**：ISR / SSG 页面渲染时不能读请求头（读了就会变成 SSR），所以页面渲染过程中调 Java 的日志，`requestId` 是每次调用单独生成的；这部分日志用 `javaRequestId` 和 Java 关联，用 `url`、`@timestamp` 定位。页面渲染出错的 `request.error` 日志带有原始 `requestId`。

## 5. 怎么用

```ts
import { logger } from '@/lib/logger'

logger.info('order.created', { orderId, amount })
logger.warn('coupon.invalid', { code })
logger.error('payment.callback.fail', { orderId }, err)    // 第三个参数是错误对象
```

- `msg` 用固定事件名，变量放字段里。✅ `logger.info('order.created', { orderId })` ❌ `logger.info('order ' + orderId + ' created')`
- **不要打敏感信息**：字段名包含 password、token、authorization、cookie、secret、card、cvv 的会自动替换为 `[REDACTED]`，但不要依赖它，邮箱、手机号、地址也不要打完整值。
- 只在服务端用（`logger` 依赖 Node）；浏览器的错误用 Sentry（第 8 节）。
- 不要在循环里大量打 info；高频成功日志用 debug。

## 6. 配置

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `LOG_LEVEL` | info | debug / info / warn / error。test 环境 debug，pre / prod info（`deploy/k8s/overlays/<env>/configmap.env`） |
| `LOG_SLOW_MS` | 1000 | 超过这个时间的 BFF 请求、Java 调用记 warn |

线上临时打开 debug 排查：改 ConfigMap 的 `LOG_LEVEL=debug`，重启**一个** pod 观察，查完改回。

## 7. 采集与存储（运维配置）

配置文件已放在 `deploy/logging/`，交给运维部署：

| 文件 | 作用 |
| --- | --- |
| `deploy/logging/fluent-bit.conf` | Fluent Bit 采集配置：只采集 vevor-web 容器、解析 JSON、补充 k8s 信息、写入 ES（磁盘缓冲，ES 短暂不可用不丢日志） |
| `deploy/logging/es-index-template.json` | ES 索引模板：字段类型与 `src/lib/logger.ts` 输出一致 |
| `deploy/logging/es-ilm-policy.json` | 保留策略：7 天后合并、30 天后删除 |

**Fluent Bit**（EKS 上推荐用 AWS for Fluent Bit 或官方 Helm chart）的核心配置如下，完整版见 `deploy/logging/fluent-bit.conf`：

```ini
[INPUT]
    Name              tail
    Path              /var/log/containers/vevor-web-*.log
    multiline.parser  docker, cri
    Tag               kube.*

[FILTER]
    Name              kubernetes          # 补充 namespace、pod、container
    Match             kube.*
    Merge_Log         On                  # 把应用输出的 JSON 解析成字段
    Keep_Log          Off

[OUTPUT]
    Name              es                  # Java 用的同一个 ES 集群
    Match             kube.*
    Host              ${ES_HOST}
    Port              443
    tls               On
    Logstash_Format   On
    Logstash_Prefix   vevor-web-${APP_ENV}  # 索引：vevor-web-prod-2026.12.27
    Suppress_Type_Name On
    Retry_Limit       5
```

**ES 侧**：

| 事项 | 建议 |
| --- | --- |
| 索引 | 按环境、按天：`vevor-web-<env>-YYYY.MM.DD`；和 Java 的索引分开，Kibana 里用索引模式 `vevor-web-*,java-*` 一起查 |
| 映射（mapping） | 建索引模板：`requestId`、`msg`、`level`、`env`、`platform`、`version`、`url`、`path` 设为 `keyword`；`ms`、`status` 设为数字；`err.stack` 设为 `text` 不分词 |
| 保留期（ILM） | prod 热数据 7 天、温数据 30 天后删除；test / pre 7 天 |
| 容量 | 见 `docs/capacity.md` 第 5 节：按当前方案 prod 每天约 1–3GB |

## 8. 日志之外

| 工具 | 解决什么 | 建议 |
| --- | --- | --- |
| **Sentry** | 前端 JS 错误、服务端异常的堆栈聚合、告警、关联版本 | 尽快接入；前端错误日志收集不到，只能靠它。`src/instrumentation.ts` 的 `onRequestError`、`components/ErrorView.tsx` 已留好接入位置 |
| **指标监控**（CloudWatch / Prometheus + Grafana） | QPS、错误率、P95、pod CPU/内存、Redis | ALB、CloudFront、ElastiCache 自带 CloudWatch 指标，先用起来；告警阈值见 `docs/capacity.md` |
| **链路追踪**（OpenTelemetry → X-Ray / Jaeger / Elastic APM） | 一次请求在 Node、Java 各花了多少时间 | 第二阶段。Java 如果已经接了 Elastic APM，Node 也接 Elastic APM 最省事 |
| **前端性能**（web-vitals RUM） | 真实用户的 LCP、INP、CLS | 上报到 GA4 或自建接口 |

## 9. 常见排查

| 问题 | Kibana 查询 |
| --- | --- |
| 用户反馈某个请求报错 | `requestId: "<浏览器响应头 x-request-id>"` |
| 哪个 Java 接口最慢 | `msg: "upstream.slow" and env: "prod"`，按 `url` 聚合、看 `ms` 的 P95 |
| Java 有没有大面积报错 | `msg: "upstream.fail" and level: "error"`，按时间看柱状图 |
| 发版后是不是更多错误 | `level: "error"`，按 `version` 分组对比 |
| 只有 M 端有问题？ | 加条件 `platform: "m"` |
| 页面渲染崩溃 | `msg: "request.error" and routeType: "render"` |
| Redis 是否正常 | `msg: "cache.fail"`；`msg: "cache.mode"` 看每个 pod 启动时用的模式 |
| pod 是否频繁重启 | `msg: "server.start"`，按 `kubernetes.pod_name` 聚合 |
