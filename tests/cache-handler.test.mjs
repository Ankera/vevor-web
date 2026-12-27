import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCacheHandler, createMemoryStore, pack, resolveCacheMode, unpack } from '../cache-handler/core.mjs'

const page = (tags = 'goods:1') => ({
  kind: 'APP_PAGE',
  html: '<html>' + 'x'.repeat(50_000) + '</html>',
  rscData: Buffer.from('rsc-payload'),
  segmentData: new Map([['/_tree', Buffer.from('seg')]]),
  status: 200,
  headers: { 'x-next-cache-tags': tags },
  postponed: undefined,
})
const fetchValue = { kind: 'FETCH', data: { headers: {}, body: 'eyJpZCI6MX0=', status: 200, url: 'http://java/goods/1' }, revalidate: 300 }

test('序列化：Buffer、Map 往返不变，HTML 压缩明显', () => {
  const v = page()
  const buf = pack({ value: v, lastModified: 1 })
  const back = unpack(buf).value
  assert.equal(back.html, v.html)
  assert.ok(Buffer.isBuffer(back.rscData) && back.rscData.toString() === 'rsc-payload')
  assert.ok(back.segmentData instanceof Map && back.segmentData.get('/_tree').toString() === 'seg')
  assert.ok(buf.length < 1000, `压缩后 ${buf.length} 字节`) // 50KB 重复内容
})

test('两个 pod 共用缓存：A 写入，B 能读到', async () => {
  const store = createMemoryStore()
  const H = createCacheHandler({ getStore: async () => store, buildId: 'b1' })
  const podA = new H({}), podB = new H({})
  await podA.set('/m/goods/10321/1', page(), { cacheControl: { revalidate: 300 } })
  const got = await podB.get('/m/goods/10321/1', { kind: 'APP_PAGE' })
  assert.equal(got.value.status, 200)
  assert.deepEqual(got.cacheControl, { revalidate: 300 })
})

test('revalidateTag 在 A 调用，B 也失效（立即）', async () => {
  const store = createMemoryStore()
  const H = createCacheHandler({ getStore: async () => store })
  const podA = new H({}), podB = new H({})
  await podB.set('/m/goods/10321/1', page('goods:1,category:10321'), {})
  await podB.set('fetch-key', fetchValue, { fetchCache: true, tags: ['goods:1'] })
  await new Promise((r) => setTimeout(r, 5))
  await podA.revalidateTag(['goods:1'], { expire: 0 })
  assert.equal(await podB.get('/m/goods/10321/1', { kind: 'APP_PAGE' }), null)
  assert.equal(await podB.get('fetch-key', { kind: 'FETCH', tags: ['goods:1'] }), null)
  // 失效之后重新写入的缓存是新的，可以读到
  await podB.set('/m/goods/10321/1', page('goods:1'), {})
  assert.ok(await podA.get('/m/goods/10321/1', { kind: 'APP_PAGE' }))
})

test('stale 模式：先返回旧的（lastModified = -1），后台更新', async () => {
  const store = createMemoryStore()
  const H = createCacheHandler({ getStore: async () => store })
  const h = new H({})
  await h.set('/pc', page('goods:list'), {})
  await new Promise((r) => setTimeout(r, 5))
  await h.revalidateTag('goods:list', { expire: 31536000 })
  const got = await h.get('/pc', { kind: 'APP_PAGE' })
  assert.equal(got.lastModified, -1)
})

test('页面缓存按版本隔离，接口数据缓存跨版本共用', async () => {
  const store = createMemoryStore()
  const V1 = createCacheHandler({ getStore: async () => store, buildId: 'v1' })
  const V2 = createCacheHandler({ getStore: async () => store, buildId: 'v2' })
  await new V1({}).set('/pc', page(), {})
  await new V1({}).set('f', fetchValue, { fetchCache: true, tags: [] })
  assert.equal(await new V2({}).get('/pc', { kind: 'APP_PAGE' }), null)
  assert.ok(await new V2({}).get('f', { kind: 'FETCH', tags: [] }))
})

test('Redis 挂了：读当作没缓存、写忽略，不抛错', async () => {
  const errors = []
  const broken = { get: () => new Promise(() => {}), set: async () => { throw new Error('down') }, hmGet: async () => { throw new Error('down') }, hSet: async () => { throw new Error('down') } }
  const H = createCacheHandler({ getStore: async () => broken, timeout: 50, onError: (l) => errors.push(l) })
  const h = new H({})
  const t = Date.now()
  assert.equal(await h.get('/pc', { kind: 'APP_PAGE' }), null)
  assert.ok(Date.now() - t < 500, '超时后立即返回')
  await h.set('/pc', page(), {})
  await h.revalidateTag('goods:1')
  assert.ok(errors.includes('get') && errors.includes('set'))
  const H2 = createCacheHandler({ getStore: async () => { throw new Error('connect refused') }, onError: () => {} })
  assert.equal(await new H2({}).get('/pc', { kind: 'APP_PAGE' }), null)
})

test('保留时间：revalidate 的 24 倍（至少 1 小时），不超过上限', async () => {
  const ttls = []
  const store = { ...createMemoryStore(), set: async (_k, _b, ttl) => ttls.push(ttl) }
  const H = createCacheHandler({ getStore: async () => store, maxTtl: 86400 })
  const h = new H({})
  await h.set('a', page(), { cacheControl: { revalidate: 300 } })
  await h.set('b', page(), { cacheControl: { revalidate: 60 } })
  await h.set('c', page(), { cacheControl: { revalidate: 3600 } })
  await h.set('d', page(), { cacheControl: { revalidate: 300, expire: 600 } })
  assert.deepEqual(ttls, [7200, 3600, 86400, 600])
})

test('开关 REDIS_CACHE', () => {
  assert.equal(resolveCacheMode({}).mode, 'memory')
  assert.equal(resolveCacheMode({ REDIS_URL: 'redis://x' }).mode, 'memory') // 只配地址不开开关：不用 Redis
  assert.equal(resolveCacheMode({ REDIS_CACHE: 'off', REDIS_URL: 'redis://x' }).mode, 'memory')
  assert.equal(resolveCacheMode({ REDIS_CACHE: 'ON', REDIS_URL: 'redis://x' }).mode, 'redis')
  assert.equal(resolveCacheMode({ REDIS_CACHE: 'true', REDIS_URL: 'redis://x' }).mode, 'redis')
  const r = resolveCacheMode({ REDIS_CACHE: 'on' })
  assert.equal(r.mode, 'memory')
  assert.equal(r.warn, true)
})
