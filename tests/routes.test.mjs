import assert from 'node:assert/strict'
import { test } from 'node:test'
import { href } from '../src/config/routes.ts'
import { hasPlatform, matchRoute, toInternalPath } from '../src/lib/router/match.ts'

const resolve = (path, platform) => {
  const r = matchRoute(path)
  return r && hasPlatform(r.def, platform) ? `/${platform}${toInternalPath(r.def, r.params)}` : '404'
}

test('真实商品 URL → 商品详情，拿到 catId 和 id', () => {
  const r = matchRoute('/diesel-heater-c_10321/vevor-diesel-air-heater-diesel-parking-heater-8-kw-dc-12-24v-with-remote-control-p_010918716540')
  assert.equal(r.name, 'goods')
  assert.equal(r.params.catId, '10321')
  assert.equal(r.params.id, '010918716540')
  assert.equal(toInternalPath(r.def, r.params), '/goods/10321/010918716540')
})

test('规则顺序与 404', () => {
  assert.equal(matchRoute('/s/foo-p_123').name, 'search')
  assert.equal(matchRoute('/diesel-heater-c_10321').name, 'category')
  for (const p of ['/goods/010918716540', '/x/y-p_1', '/a-c_abc/foo-p_1', '/a-c_1/b-c_2/foo-p_1', '/nope']) {
    assert.equal(matchRoute(p), undefined, p)
  }
})

test('单端页面：另一端 404', () => {
  assert.equal(resolve('/compare', 'pc'), '/pc/compare')
  assert.equal(resolve('/compare', 'm'), '404')
  assert.equal(resolve('/me', 'm'), '/m/me')
  assert.equal(resolve('/me', 'pc'), '404')
})

test('href 生成的链接能被同一条规则匹配回来', () => {
  const g = { id: '010918716540', slug: 'vevor-heater', category: { id: '10321', slug: 'diesel-heater' } }
  assert.equal(href.goods(g), '/diesel-heater-c_10321/vevor-heater-p_010918716540')
  assert.equal(matchRoute(href.goods(g)).name, 'goods')
  // 搜索：连字符 slug（与线上一致）
  assert.equal(href.search('Small Electric  Space Heater'), '/s/small-electric-space-heater')
  assert.equal(matchRoute(href.search('ice maker')).params.keyword, 'ice-maker')
})
