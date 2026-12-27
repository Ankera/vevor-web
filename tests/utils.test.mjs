import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildQuery, formatDiscount, formatPrice, isEmail, isStrongPassword, safeRedirect, slugify, truncate, withQuery } from '../src/utils/index.ts'

test('format', () => {
  assert.equal(formatPrice(1299.9), '$1,299.90')
  assert.equal(formatPrice(9.5, 'EUR', 'de-DE'), '9,50 €')
  assert.equal(formatDiscount(129.99, 199.99), '-35%')
  assert.equal(formatDiscount(10), '')
})

test('string / url', () => {
  assert.equal(slugify('VEVOR Diesel Héater 8KW!'), 'vevor-diesel-heater-8kw')
  assert.equal(truncate('VEVOR Diesel Heater', 10), 'VEVOR Dies…')
  assert.equal(buildQuery({ page: 2, sort: '', tag: ['a', 'b'], x: null }), 'page=2&tag=a&tag=b')
  assert.equal(withQuery('/s/ice?x=1', { page: 2 }), '/s/ice?x=1&page=2')
  assert.equal(safeRedirect('//evil.com'), '/')
  assert.equal(safeRedirect('https://evil.com'), '/')
  assert.equal(safeRedirect('/account'), '/account')
})

test('validate', () => {
  assert.ok(isEmail('demo@vevor.com'))
  assert.ok(!isEmail('demo@vevor'))
  assert.ok(isStrongPassword('abc12345'))
  assert.ok(!isStrongPassword('abcdefgh'))
})
