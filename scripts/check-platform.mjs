/**
 * 校验 CloudFront Function 和项目里的端识别结果一致（两边各有一份正则）。
 * 运行：pnpm check:platform
 */
import { readFileSync } from 'node:fs'
import { register } from 'node:module'
import vm from 'node:vm'

const ROOT = new URL('..', import.meta.url)
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(spec, ctx, next) {
    if (spec.startsWith('@/')) return next(${JSON.stringify(ROOT.href)} + 'src/' + spec.slice(2) + '.ts', ctx)
    return next(spec, ctx)
  }`))
const { detectPlatform } = await import('../src/lib/platform.ts')
const { readEdge } = await import('../src/lib/edge.ts')

const sandbox = {}
vm.runInNewContext(readFileSync(new URL('deploy/cloudfront/platform-function.js', ROOT), 'utf8') + ';this.handler = handler', sandbox)

const UA = {
  'Mac Chrome': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
  'Windows Edge': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0',
  iPhone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
  iPad: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
  'Android phone': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
  'Android tablet': 'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
  Googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'Googlebot smartphone': 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 (compatible; Googlebot/2.1)',
  empty: '',
}

let failed = 0
for (const [name, ua] of Object.entries(UA)) {
  const req = { headers: { 'user-agent': { value: ua }, 'x-header-platform': { value: 'FAKE' }, 'x-header-bot': { value: 'true' } }, cookies: {} }
  const out = sandbox.handler({ request: req }).headers
  const edge = out['x-header-platform'].value
  const edgeBot = out['x-header-bot']?.value ?? '-'
  // 本地（没有 CDN 头）：项目自己按 UA 判断，结果要和 CDN 一样
  const app = detectPlatform(new Headers({ 'user-agent': ua }))
  // 线上：项目收到 CDN 写的头（故意给相反的 UA），结论必须以 CDN 为准
  const cdnHeaders = new Headers({ 'user-agent': edge === 'm' ? 'Macintosh' : 'iPhone Mobile', 'x-header-platform': edge })
  if (out['x-header-bot']) cdnHeaders.set('x-header-bot', out['x-header-bot'].value)
  const viaHeader = detectPlatform(cdnHeaders)
  const appBot = readEdge(cdnHeaders).bot
  const ok = edge === app && viaHeader === edge && appBot === (edgeBot === 'true')
  if (!ok) failed++
  console.log(`${ok ? '✓' : '✗'} ${name.padEnd(22)} CDN=${edge} bot=${edgeBot.padEnd(4)} 项目=${app}`)
}
if (failed) { console.error(`✗ ${failed} 个结果不一致`); process.exit(1) }
console.log('✓ CloudFront Function 与 src/lib/platform.ts 识别结果一致')
