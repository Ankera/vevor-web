import assert from 'node:assert/strict'
import http from 'node:http'
import { after, before, test } from 'node:test'
import { createRequest, HttpError, isCancel } from '../src/lib/request/core.ts'
import { unwrapEnvelope } from '../src/lib/request/interceptors.ts'

let base, srv
before(async () => {
  srv = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    res.setHeader('content-type', 'application/json')
    const delay = Number(url.searchParams.get('delay') ?? 0)
    setTimeout(() => {
      if (url.pathname === '/biz') return res.end(JSON.stringify({ code: 1001, message: 'Out of stock', data: null }))
      if (url.pathname === '/404') { res.statusCode = 404; return res.end('{}') }
      res.end(JSON.stringify({ code: 0, data: { path: url.pathname, q: url.searchParams.get('q'), auth: req.headers.authorization ?? null } }))
    }, delay)
  }).listen(0)
  await new Promise((r) => srv.once('listening', r))
  base = `http://127.0.0.1:${srv.address().port}`
})
after(() => srv.close())

const settle = async (ps) => (await Promise.allSettled(ps)).map((r) => (r.status === 'fulfilled' ? 'ok' : isCancel(r.reason) ? 'CANCELED' : r.reason.code))

test('拦截器：请求加头、响应解包、业务错误', async () => {
  const api = createRequest({ baseURL: base })
  api.interceptors.request.use((c) => ({ ...c, headers: { ...c.headers, Authorization: 'Bearer t' } }))
  api.interceptors.response.use(unwrapEnvelope)
  assert.deepEqual(await api.get('/ok', { params: { q: 'ice maker', empty: '' } }), { path: '/ok', q: 'ice maker', auth: 'Bearer t' })
  await assert.rejects(api.get('/biz'), (e) => e instanceof HttpError && e.code === 1001 && e.message === 'Out of stock')
  await assert.rejects(api.get('/404'), (e) => e.status === 404)
})

test('错误拦截器可以返回兜底值', async () => {
  const api = createRequest({ baseURL: base })
  api.interceptors.response.use(undefined, (e) => (e.status === 404 ? 'fallback' : Promise.reject(e)))
  assert.equal(await api.get('/404'), 'fallback')
})

test('超时', async () => {
  const api = createRequest({ baseURL: base, timeout: 30 })
  await assert.rejects(api.get('/slow', { params: { delay: 200 } }), (e) => e.code === 'TIMEOUT')
})

test('取消重复请求', async () => {
  const c = createRequest({ baseURL: base, cancelPrevious: true })
  const slow = { delay: 80 }
  assert.deepEqual(await settle([c.get('/a', { params: slow }), c.get('/a', { params: slow }), c.get('/a', { params: slow })]), ['CANCELED', 'CANCELED', 'ok'])
  assert.deepEqual(await settle([c.get('/a', { params: { ...slow, q: 1 } }), c.get('/a', { params: { ...slow, q: 2 } })]), ['ok', 'ok'])
  assert.deepEqual(await settle([c.get('/a', { params: slow }), c.get('/a', { params: slow, cancelPrevious: false })]), ['ok', 'ok'])
  assert.deepEqual(await settle([c.post('/a', 1, { params: slow }), c.post('/a', 1, { params: slow })]), ['ok', 'ok'])
  assert.deepEqual(await settle([c.get('/a', { params: { ...slow, q: 'i' }, cancelKey: 's' }), c.get('/a', { params: { ...slow, q: 'ic' }, cancelKey: 's' })]), ['CANCELED', 'ok'])
})

test('服务端实例默认不取消（多用户共用一个实例）', async () => {
  const s = createRequest({ baseURL: base })
  assert.deepEqual(await settle([s.get('/a', { params: { delay: 50 } }), s.get('/a', { params: { delay: 50 } })]), ['ok', 'ok'])
})
