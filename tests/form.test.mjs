import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isEmptyValue, validateRules } from '../src/components/form/rules.ts'
import { FormStore } from '../src/components/form/store.ts'

test('isEmptyValue', () => {
  for (const v of [undefined, null, '', [], false]) assert.equal(isEmptyValue(v), true, String(v))
  for (const v of ['a', 0, ['x'], true]) assert.equal(isEmptyValue(v), false, String(v))
  assert.equal(isEmptyValue('  ', true), true)
})

test('validateRules', async () => {
  assert.equal(await validateRules([{ required: true }], '', {}, 'Email'), 'Email is required')
  assert.equal(await validateRules([{ type: 'email' }], 'a@b'), 'Please enter a valid email address')
  assert.equal(await validateRules([{ type: 'email' }], ''), undefined) // 选填且为空：不校验格式
  assert.equal(await validateRules([{ min: 8 }], 'abc', {}, 'Password'), 'Password must be at least 8 characters')
  assert.equal(await validateRules([{ max: 2 }], ['a', 'b', 'c']), 'Please select at most 2')
  assert.equal(await validateRules([{ pattern: /\d/, message: 'need digit' }], 'abc'), 'need digit')
  assert.equal(await validateRules([{ required: true, message: 'accept' }], false), 'accept')
  assert.equal(await validateRules([{ validator: async (v) => (v === 'x' ? 'taken' : undefined) }], 'x'), 'taken')
  assert.equal(await validateRules([{ validator: () => { throw new Error('boom') } }], 'y'), 'boom')
  assert.equal(await validateRules([{ required: true }, { type: 'email' }], 'demo@vevor.com'), undefined)
})

test('FormStore：值、订阅、校验、重置', async () => {
  const s = new FormStore()
  s.initialize({ email: 'a' })
  s.initialize({ email: 'ignored' }) // 只生效一次
  let calls = 0
  const off = s.subscribe(() => calls++)
  s.registerField('email', { rules: [{ type: 'email' }], label: 'Email', id: 'f-email' })
  s.registerField('agree', { rules: [{ required: true, message: 'accept' }], label: 'agree', id: 'f-agree' })

  const r1 = await s.validateFields()
  assert.deepEqual(r1.errors.map((e) => [e.name, e.message, e.id]), [
    ['email', 'Please enter a valid email address', 'f-email'],
    ['agree', 'accept', 'f-agree'],
  ])
  s.setFieldValue('email', 'demo@vevor.com')
  s.setFieldValue('agree', true)
  const r2 = await s.validateFields()
  assert.equal(r2.errors.length, 0)
  assert.deepEqual(r2.values, { email: 'demo@vevor.com', agree: true })

  s.setFieldError('email', 'already registered')
  assert.equal(s.getFieldError('email'), 'already registered')
  s.resetFields()
  assert.equal(s.getFieldValue('email'), 'a')
  assert.equal(s.getFieldError('email'), undefined)
  assert.ok(calls > 0)
  off()
})

test('FormStore：异步校验过期结果被丢弃', async () => {
  const s = new FormStore()
  let n = 0
  s.registerField('u', {
    rules: [{ validator: async (v) => { const my = ++n; await new Promise((r) => setTimeout(r, my === 1 ? 40 : 5)); return v === 'bad' ? 'bad' : undefined } }],
    label: 'u',
    id: 'u',
  })
  s.setFieldValue('u', 'bad')
  const p1 = s.validateField('u') // 慢
  s.setFieldValue('u', 'good')
  await s.validateField('u') // 快，先返回
  await p1
  assert.equal(s.getFieldError('u'), undefined) // 慢的旧结果没有覆盖新结果
})
