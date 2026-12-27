import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NextRequest } from 'next/server'
import { proxy } from '../src/proxy.ts'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148'
const run = (path, { method = 'GET', headers = {} } = {}) => {
  const res = proxy(new NextRequest(`http://localhost${path}`, { method, headers }))
  return {
    rewrite: (res.headers.get('x-middleware-rewrite') ?? '').replace('http://localhost', ''),
    cache: res.headers.get('cache-control'),
    platform: res.headers.get('x-platform'),
  }
}

test('按路由表输出 CDN 缓存时间', () => {
  assert.match(run('/').cache, /s-maxage=300,/)
  assert.match(run('/login').cache, /s-maxage=1800,/)
  assert.match(run('/s/ice').cache, /s-maxage=300,/)
  const g = run('/diesel-heater-c_10321/vevor-x-p_010918716540', { headers: { 'x-header-platform': 'm' } })
  assert.equal(g.rewrite, '/m/goods/10321/010918716540')
  assert.match(g.cache, /^public, max-age=0, s-maxage=300, stale-while-revalidate=60/)
})

test('不缓存的路由、404、非 GET', () => {
  assert.match(run('/me', { headers: { 'user-agent': IPHONE } }).cache, /^private, no-cache, no-store/)
  const nf = run('/nope')
  assert.equal(nf.rewrite, '/pc/__not-found')
  assert.match(nf.cache, /s-maxage=60,/)
  assert.match(run('/me').cache, /s-maxage=60,/) // PC 访问仅 M 页面 → 404 → 短缓存
  assert.equal(run('/login', { method: 'POST' }).cache, null) // Server Action 等 POST 不设置
})

test('CDN 头决定端', () => {
  assert.equal(run('/', { headers: { 'x-header-platform': 'm' } }).platform, 'm')
  assert.equal(run('/', { headers: { 'user-agent': IPHONE } }).platform, 'm')
  assert.equal(run('/', { headers: { 'user-agent': IPHONE, 'x-header-platform': 'pc' } }).platform, 'pc')
})

test('购物车 / 结算：checkout 布局组，不缓存', () => {
  const c = run('/cart')
  assert.equal(c.rewrite, '/pc/cart') // 布局组 (checkout) 不出现在内部路径里
  assert.match(c.cache, /^private, no-cache/)
  assert.equal(run('/checkout', { headers: { 'x-header-platform': 'm' } }).rewrite, '/m/checkout')
})

test('查询参数：默认全部去掉，白名单保留并排序，追踪参数永远去掉', async () => {
  const { pickQuery, isTrackingParam } = await import('../src/lib/router/query.ts')
  const sp = new URLSearchParams('utm_source=google&gclid=abc&sort=price&page=2&x=1&page=3')
  assert.equal(pickQuery(sp), '')
  assert.equal(pickQuery(sp, ['page', 'sort']), '?page=2&page=3&sort=price')
  assert.equal(pickQuery(sp, ['utm_source', 'page']), '?page=2&page=3')
  assert.ok(isTrackingParam('utm_campaign') && isTrackingParam('fbclid') && !isTrackingParam('page'))
  // proxy：商品页没有白名单 → 内部路径不带任何参数
  const g = run('/diesel-heater-c_10321/vevor-x-p_010918716540?utm_source=google&gclid=abc&color=red')
  assert.equal(g.rewrite, '/pc/goods/10321/010918716540')
})
