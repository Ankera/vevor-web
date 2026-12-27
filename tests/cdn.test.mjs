import assert from 'node:assert/strict'
import { test } from 'node:test'
import { routes } from '../src/config/routes.ts'
import { cdnCacheControl, ttlSeconds } from '../src/lib/router/cdn.ts'

test('时间换算', () => {
  assert.equal(ttlSeconds('30m'), 1800)
  assert.equal(ttlSeconds('5m'), 300)
  assert.equal(ttlSeconds('1h'), 3600)
  assert.equal(ttlSeconds('90s'), 90)
  assert.equal(ttlSeconds('none'), 0)
  assert.throws(() => ttlSeconds('30min'))
})

test('Cache-Control', () => {
  assert.equal(cdnCacheControl('30m'), 'public, max-age=0, s-maxage=1800, stale-while-revalidate=60, stale-if-error=86400')
  assert.equal(cdnCacheControl('5m'), 'public, max-age=0, s-maxage=300, stale-while-revalidate=60, stale-if-error=86400')
  assert.match(cdnCacheControl('none'), /^private, no-cache, no-store/)
})

test('每个路由都配置了合法的 cdn 时间', () => {
  for (const [name, def] of Object.entries(routes)) {
    assert.doesNotThrow(() => ttlSeconds(def.cdn), name)
  }
  assert.equal(routes.goods.cdn, '5m')
  assert.equal(routes.me.cdn, 'none')
})
