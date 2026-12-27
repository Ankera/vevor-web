import assert from 'node:assert/strict'
import { test } from 'node:test'

test('logger：生产环境输出 JSON，带上下文、脱敏、错误', async () => {
  process.env.NODE_ENV = 'production'
  process.env.APP_PLATFORM = 'm'
  const { logger, runWithContext } = await import('../src/lib/logger.ts?prod')
  const lines = []
  const orig = { out: process.stdout.write, err: process.stderr.write }
  process.stdout.write = process.stderr.write = (s) => (lines.push(String(s)), true)
  try {
    runWithContext({ requestId: 'req-1' }, () => {
      logger.info('bff.access', { path: '/api/bff/user/profile', status: 200, ms: 12, password: 'x', token: 'y' })
      logger.error('upstream.fail', { url: '/goods/1' }, Object.assign(new Error('boom'), { status: 502 }))
    })
    logger.debug('hidden')
  } finally {
    process.stdout.write = orig.out
    process.stderr.write = orig.err
    delete process.env.APP_PLATFORM
  }
  assert.equal(lines.length, 2) // debug 默认不输出
  const a = JSON.parse(lines[0])
  assert.equal(a.msg, 'bff.access')
  assert.equal(a.requestId, 'req-1')
  assert.equal(a.platform, 'm')
  assert.equal(a.password, '[REDACTED]')
  assert.equal(a.token, '[REDACTED]')
  const b = JSON.parse(lines[1])
  assert.equal(b.level, 'error')
  assert.equal(b.err.message, 'boom')
  assert.equal(b.err.status, 502)
})
