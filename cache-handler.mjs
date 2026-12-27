/**
 * Next.js 缓存处理器入口（next.config.ts 的 cacheHandler 指向这里，只在生产构建 / 运行时启用）
 *
 * 开关：环境变量 REDIS_CACHE（运行时读取，改完重启 pod 即可，不用重新构建）
 *   REDIS_CACHE=on  + REDIS_URL → 所有 pod 共用 Redis 里的一份缓存（多 pod 线上推荐）
 *   REDIS_CACHE=off（或不设置） → 每个 pod 自己的内存缓存，不连 Redis
 *   Redis 连不上、超时 → 读取当作没缓存（直接渲染），写入忽略；网站不会因为 Redis 挂掉
 *
 * 核心逻辑在 cache-handler/core.mjs，详见 docs/build.md 第 17 节。
 */
import { createCacheHandler, createMemoryStore, resolveCacheMode } from './cache-handler/core.mjs'

const REDIS_URL = process.env.REDIS_URL

/** 与 src/lib/logger.ts 相同格式的 JSON 日志（这个文件在 src 外，不能 import TS） */
function log(level, msg, fields) {
  const entry = { '@timestamp': new Date().toISOString(), level, msg, service: 'vevor-web', env: process.env.APP_ENV || 'local', platform: process.env.APP_PLATFORM || 'all', version: process.env.GIT_SHA || 'dev', ...fields }
  ;(level === 'info' ? process.stdout : process.stderr).write(JSON.stringify(entry) + '\n')
}
const { mode, reason, warn } = resolveCacheMode()
// 启动时打印一次，方便在 pod 日志里确认当前用的是哪种缓存
log(warn ? 'warn' : 'info', 'cache.mode', { mode, reason })
const memory = createMemoryStore(Number(process.env.CACHE_MEMORY_ENTRIES) || 1000)

let storePromise
let lastErrorLog = 0

function logError(label, err) {
  // 每分钟最多打一条，避免 Redis 故障时刷屏
  const now = Date.now()
  if (now - lastErrorLog < 60_000) return
  lastErrorLog = now
  log('error', 'cache.fail', { op: label, err: err instanceof Error ? err.message : String(err) })
}

async function connectRedis() {
  const { createClient, RESP_TYPES } = await import('redis')
  const client = createClient({
    url: REDIS_URL,
    socket: {
      connectTimeout: 2000,
      reconnectStrategy: (retries) => Math.min(retries * 200, 5000), // 断线自动重连
    },
    disableOfflineQueue: true, // 断线时请求立即失败（走兜底），而不是排队等待
  })
  client.on('error', (err) => logError('redis', err))
  await client.connect()
  // 缓存内容是 gzip 二进制，读取时要拿 Buffer 而不是字符串
  const bin = client.withTypeMapping({ [RESP_TYPES.BLOB_STRING]: Buffer })
  return {
    get: (key) => bin.get(key),
    set: (key, buf, ttlSec) => client.set(key, buf, { EX: ttlSec }),
    hmGet: (hash, fields) => client.hmGet(hash, fields),
    hSet: (hash, field, value) => client.hSet(hash, field, value),
  }
}

function getStore() {
  if (mode !== 'redis') return Promise.resolve(memory) // 开关关闭：不加载 redis 包、不建立连接
  if (!storePromise) {
    storePromise = connectRedis().catch((err) => {
      storePromise = undefined // 下次请求再尝试连接
      throw err
    })
  }
  return storePromise
}

const CacheHandler = createCacheHandler({
  getStore,
  prefix: process.env.CACHE_PREFIX || 'vevor-web',
  buildId: process.env.GIT_SHA || 'local',
  timeout: Number(process.env.CACHE_TIMEOUT_MS) || 300,
  onError: logError,
})

export default CacheHandler
