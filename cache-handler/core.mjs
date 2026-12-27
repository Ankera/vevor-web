/**
 * Next.js 共享缓存处理器（核心逻辑，与 Redis 解耦，便于单测）
 *
 * Next 的缓存里有两类数据，都经过这里：
 *   APP_PAGE  页面缓存：ISR / SSG 页面渲染好的 HTML + React 数据（rscData、segmentData）+ 响应头
 *   FETCH     数据缓存：服务端 fetch Java 接口的响应（services 里带 next.revalidate / tags 的请求）
 *
 * 存储结构（store 是 Redis，或者没有 Redis 时的进程内存）：
 *   <prefix>:page:<buildId>:<key>   页面缓存，按版本隔离（新版本发布后不会读到旧版本渲染的页面）
 *   <prefix>:fetch:<key>            数据缓存，不分版本（发版后 Java 数据缓存仍然可用，pod 启动不冷）
 *   <prefix>:tags                   哈希表：tag → { stale, expired }，记录哪些 tag 什么时候失效
 * 每条缓存：JSON（Buffer、Map 转成可序列化格式）→ gzip 压缩，HTML 一般能压到 1/4～1/5。
 *
 * 为什么 tag 失效要存在这里：Next 在使用自定义缓存处理器时，revalidateTag 只会调用到这里，
 * 不会同步给其他 pod。所以失效记录必须放在共享存储里，并且每次读取缓存时由这里自己检查。
 */
import { gunzipSync, gzipSync } from 'node:zlib'

const DAY = 86400

// ---------- 序列化：Buffer / Map ↔ JSON ----------
function encode(value) {
  if (value === null || typeof value !== 'object') return value
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return { __b64: Buffer.from(value).toString('base64') }
  if (value instanceof Map) return { __map: [...value].map(([k, v]) => [k, encode(v)]) }
  if (Array.isArray(value)) return value.map(encode)
  const out = {}
  for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = encode(v)
  return out
}

function decode(value) {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(decode)
  if (typeof value.__b64 === 'string') return Buffer.from(value.__b64, 'base64')
  if (Array.isArray(value.__map)) return new Map(value.__map.map(([k, v]) => [k, decode(v)]))
  const out = {}
  for (const [k, v] of Object.entries(value)) out[k] = decode(v)
  return out
}

export const pack = (entry) => gzipSync(JSON.stringify(encode(entry)))
export const unpack = (buf) => decode(JSON.parse(gunzipSync(buf).toString('utf8')))

/** 超时保护：Redis 慢或挂了，不能拖慢页面 */
function withTimeout(promise, ms) {
  let t
  return Promise.race([
    promise.finally(() => clearTimeout(t)),
    new Promise((_, reject) => {
      t = setTimeout(() => reject(new Error(`cache timeout ${ms}ms`)), ms)
    }),
  ])
}

/**
 * 创建 Next 需要的 CacheHandler 类
 * @param {object} opts
 * @param {() => Promise<Store>} opts.getStore   Store: { get(key), set(key, buf, ttlSec), hmGet(hash, fields), hSet(hash, field, value) }
 * @param {string} [opts.prefix]                 key 前缀，多个环境共用一个 Redis 时区分
 * @param {string} [opts.buildId]                版本号（GIT_SHA），页面缓存按版本隔离
 * @param {number} [opts.maxTtl]                 每条缓存最长保留时间（秒），过期由 Redis 自动删除
 * @param {number} [opts.timeout]                单次读写超时（毫秒）
 * @param {(msg: string, err?: unknown) => void} [opts.onError]
 */
export function createCacheHandler({ getStore, prefix = 'vevor-web', buildId = 'dev', maxTtl = 7 * DAY, timeout = 300, onError = () => {} }) {
  const tagsKey = `${prefix}:tags`

  const keyOf = (key, kind) => (kind === 'FETCH' ? `${prefix}:fetch:${key}` : `${prefix}:page:${buildId}:${key}`)

  async function safe(fn, fallback, label) {
    try {
      const store = await getStore()
      return await withTimeout(fn(store), timeout)
    } catch (err) {
      onError(label, err)
      return fallback
    }
  }

  /** 缓存的 tag 里有没有在它生成之后失效的：'expired' 直接当没缓存；'stale' 先返回旧的、后台重新生成 */
  async function tagState(tags, lastModified) {
    if (!tags.length) return 'fresh'
    const raw = await safe((s) => s.hmGet(tagsKey, tags), [], 'tags:get')
    const now = Date.now()
    let state = 'fresh'
    for (const r of raw) {
      if (!r) continue
      const { stale, expired } = JSON.parse(r)
      if (typeof expired === 'number' && expired <= now && expired > lastModified) return 'expired'
      if (typeof stale === 'number' && stale > lastModified) state = 'stale'
    }
    return state
  }

  return class SharedCacheHandler {
    constructor(ctx = {}) {
      // 本次请求里已经 revalidate 过的 tag（Next 传入），这些 tag 的数据缓存直接视为失效
      this.revalidatedTags = ctx.revalidatedTags ?? []
    }

    async get(key, ctx = {}) {
      const kind = ctx.kind ?? (ctx.fetchCache ? 'FETCH' : 'APP_PAGE')
      const buf = await safe((s) => s.get(keyOf(key, kind)), null, 'get')
      if (!buf) return null

      let entry
      try {
        entry = unpack(Buffer.isBuffer(buf) ? buf : Buffer.from(buf))
      } catch (err) {
        onError('unpack', err)
        return null
      }
      const value = entry.value

      // 这条缓存关联的 tag
      let tags = []
      if (value?.kind === 'FETCH') {
        tags = [...(ctx.tags ?? []), ...(ctx.softTags ?? []), ...(entry.tags ?? [])]
        if (tags.some((t) => this.revalidatedTags.includes(t))) return null
      } else {
        const header = value?.headers?.['x-next-cache-tags']
        if (typeof header === 'string' && header) tags = header.split(',')
      }

      const state = await tagState([...new Set(tags)], entry.lastModified)
      if (state === 'expired') return null
      // lastModified = -1：Next 视为过期，先返回旧内容，同时后台重新生成
      return state === 'stale' ? { ...entry, lastModified: -1 } : entry
    }

    async set(key, data, ctx = {}) {
      if (!data) return
      const kind = data.kind === 'FETCH' ? 'FETCH' : 'APP_PAGE'
      const cacheControl = ctx.fetchCache ? undefined : ctx.cacheControl
      const entry = {
        value: data,
        lastModified: Date.now(),
        cacheControl,
        tags: kind === 'FETCH' ? (ctx.tags ?? data.tags ?? []) : undefined,
      }
      // 保留时间：Next 给了 expire 就用它；否则用 revalidate 的 24 倍（至少 1 小时），最长 maxTtl。
      // 过期的缓存在 revalidate 之后仍会被读到（先返回旧的、后台更新），所以要比 revalidate 长得多
      const revalidate = cacheControl?.revalidate ?? data.revalidate
      const expire = cacheControl?.expire
      const ttl = Math.min(
        maxTtl,
        typeof expire === 'number' ? expire : typeof revalidate === 'number' ? Math.max(revalidate * 24, 3600) : maxTtl,
      )
      let buf
      try {
        buf = pack(entry)
      } catch (err) {
        onError('pack', err)
        return
      }
      await safe((s) => s.set(keyOf(key, kind), buf, Math.max(1, Math.floor(ttl))), undefined, 'set')
    }

    /**
     * /api/revalidate → revalidateTag(tag, profile) → 这里
     *   durations 为空或 expire = 0：立即失效（下一次请求重新生成）
     *   有 expire：立即标记为 stale（先返回旧的、后台更新），expire 秒后彻底失效
     */
    async revalidateTag(tags, durations) {
      const list = (typeof tags === 'string' ? [tags] : tags).filter(Boolean)
      if (!list.length) return
      const now = Date.now()
      const prev = await safe((s) => s.hmGet(tagsKey, list), [], 'tags:get')
      await Promise.all(
        list.map((tag, i) => {
          const old = prev[i] ? JSON.parse(prev[i]) : {}
          const next = durations
            ? { ...old, stale: now, ...(durations.expire !== undefined ? { expired: now + durations.expire * 1000 } : {}) }
            : { ...old, expired: now }
          return safe((s) => s.hSet(tagsKey, tag, JSON.stringify(next)), undefined, 'tags:set')
        }),
      )
    }

    resetRequestCache() {}
  }
}

/**
 * 没有 Redis 时的兜底存储（进程内存，LRU）。本地开发、构建、Redis 未配置时使用。
 * 注意：它只在单个 pod 内有效，多 pod 线上必须配置 REDIS_URL。
 */
export function createMemoryStore(maxEntries = 1000) {
  const data = new Map() // key → { buf, expiresAt }
  const hashes = new Map() // hash → Map(field → value)
  return {
    async get(key) {
      const hit = data.get(key)
      if (!hit) return null
      if (hit.expiresAt < Date.now()) {
        data.delete(key)
        return null
      }
      data.delete(key) // LRU：移到最后
      data.set(key, hit)
      return hit.buf
    },
    async set(key, buf, ttlSec) {
      data.delete(key)
      data.set(key, { buf, expiresAt: Date.now() + ttlSec * 1000 })
      while (data.size > maxEntries) data.delete(data.keys().next().value)
    },
    async hmGet(hash, fields) {
      const h = hashes.get(hash)
      return fields.map((f) => h?.get(f) ?? null)
    },
    async hSet(hash, field, value) {
      if (!hashes.has(hash)) hashes.set(hash, new Map())
      hashes.get(hash).set(field, value)
    },
  }
}

/**
 * 根据环境变量决定缓存存在哪里（运行时读取，改 ConfigMap 后重启 pod 即生效，不用重新构建）
 *   REDIS_CACHE=on|true|1   且配置了 REDIS_URL → 'redis'：所有 pod 共用 Redis
 *   REDIS_CACHE=on 但没有 REDIS_URL           → 'memory'，并给出警告
 *   REDIS_CACHE=off 或不设置                  → 'memory'：每个 pod 自己的内存缓存（不连 Redis）
 */
export function resolveCacheMode(env = process.env) {
  const flag = String(env.REDIS_CACHE ?? '').trim().toLowerCase()
  const enabled = ['on', 'true', '1', 'yes'].includes(flag)
  if (!enabled) return { mode: 'memory', reason: 'REDIS_CACHE 未开启' }
  if (!env.REDIS_URL) return { mode: 'memory', reason: 'REDIS_CACHE=on 但没有配置 REDIS_URL', warn: true }
  return { mode: 'redis', reason: 'REDIS_CACHE=on' }
}
