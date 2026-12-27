import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readEdge } from '../src/lib/edge.ts'
import { detectPlatform } from '../src/lib/platform.ts'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148'
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Mobile/15E148'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0'
const h = (o) => new Headers(o)

test('CDN 头优先，大小写不敏感', () => {
  assert.equal(detectPlatform(h({ 'x-header-platform': 'PC', 'user-agent': IPHONE })), 'pc')
  assert.equal(detectPlatform(h({ 'x-header-platform': ' m ', 'user-agent': MAC })), 'm')
})

test('CDN 头无效时退回 UA', () => {
  assert.equal(detectPlatform(h({ 'x-header-platform': 'tablet', 'user-agent': IPHONE })), 'm')
})

test('本地 UA 判断：平板归 PC', () => {
  assert.equal(detectPlatform(h({ 'user-agent': IPHONE })), 'm')
  assert.equal(detectPlatform(h({ 'user-agent': IPAD })), 'pc')
  assert.equal(detectPlatform(h({ 'user-agent': MAC })), 'pc')
  assert.equal(detectPlatform(h({})), 'pc')
})

test('readEdge 收集所有 x-header-*', () => {
  const e = readEdge(h({ 'x-header-platform': 'm', 'x-header-bot': 'TRUE', 'x-header-country': 'US', 'user-agent': MAC }))
  assert.equal(e.platform, 'm')
  assert.equal(e.bot, true)
  assert.deepEqual(e.raw, { 'x-header-platform': 'm', 'x-header-bot': 'TRUE', 'x-header-country': 'US' })
  assert.equal(readEdge(h({})).bot, false)
})

test('APP_PLATFORM：拆分部署时进程固定服务一端', () => {
  const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148'
  try {
    process.env.APP_PLATFORM = 'pc'
    assert.equal(detectPlatform(new Headers({ 'user-agent': IPHONE_UA, 'x-header-platform': 'm' })), 'pc')
    process.env.APP_PLATFORM = 'm'
    assert.equal(detectPlatform(new Headers({ 'user-agent': 'Macintosh' })), 'm')
    process.env.APP_PLATFORM = ''
    assert.equal(detectPlatform(new Headers({ 'user-agent': IPHONE_UA })), 'm')
  } finally {
    delete process.env.APP_PLATFORM
  }
})
