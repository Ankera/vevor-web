/**
 * 校验统一路由表 src/config/routes.ts 与实际文件是否一致：
 *   1. cdn、layout 写法正确；动态 pattern（含 :param）必须写 page
 *   2. platforms 里的每一端都有路由文件 app/<端>/(<layout>)/<page>/page.tsx 和视图 src/<端>/pages/<name>/index.tsx
 *   3. 不在 platforms 里的端不能有这个页面（报错：会让人误以为那一端能访问）
 *   4. 两端都有的页面，revalidate / dynamic 配置必须相同（PC、M 缓存行为一致）
 *   5. app/pc、app/m 下存在但没登记到路由表的页面（报错）
 * 运行：pnpm check:routes（需要 Node ≥ 22.6）
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { register } from 'node:module'
import { join, relative, sep } from 'node:path'

const ROOT_URL = new URL('..', import.meta.url)
const ROOT = ROOT_URL.pathname

// 让 Node 认识 tsconfig 里的 @/ 别名（@/xxx → src/xxx.ts）
register(
  'data:text/javascript,' +
    encodeURIComponent(`
      import { existsSync } from 'node:fs'
      import { fileURLToPath } from 'node:url'
      const tryTs = (base) => existsSync(fileURLToPath(base + '.ts')) ? base + '.ts' : base + '/index.ts'
      export async function resolve(spec, ctx, next) {
        if (spec.startsWith('@/')) return next(tryTs(${JSON.stringify(ROOT_URL.href)} + 'src/' + spec.slice(2)), ctx)
        if (spec.startsWith('.') && ctx.parentURL?.endsWith('.ts') && !spec.endsWith('.ts')) return next(tryTs(new URL(spec, ctx.parentURL).href), ctx)
        return next(spec, ctx)
      }`),
)
const { routes } = await import('../src/config/routes.ts')
const { ttlSeconds } = await import('../src/lib/router/cdn.ts')
const PLATFORMS = ['pc', 'm']
const appDir = (p) => join(ROOT, 'src/app', p)
const IGNORE = PLATFORMS.map((p) => join(appDir(p), '[storeId]', '(main)', '[...notFound]', 'page.tsx')) // 兜底 404
const errors = []
const warns = []
const rel = (f) => relative(ROOT, f).split(sep).join('/')

/** 读取页面文件里的 revalidate / dynamic 配置 */
function segmentConfig(file) {
  const src = readFileSync(file, 'utf8')
  const pick = (k) => src.match(new RegExp(`export const ${k}\\s*=\\s*([^\\n;]+)`))?.[1].trim() ?? '-'
  return `revalidate=${pick('revalidate')} dynamic=${pick('dynamic')}`
}

const registered = new Set(IGNORE)
for (const [name, def] of Object.entries(routes)) {
  try {
    ttlSeconds(def.cdn)
  } catch {
    errors.push(`[${name}] cdn 缓存时间无效：${def.cdn}（应为 30m、5m、1h、90s 或 none）`)
  }
  if (!['main', 'checkout'].includes(def.layout)) errors.push(`[${name}] layout 无效：${def.layout}`)
  if (!def.page && def.pattern.includes(':')) {
    errors.push(`[${name}] 动态规则 ${def.pattern} 必须指定 page（内部页面路径）`)
    continue
  }
  const page = def.page ?? def.pattern
  const configs = {}
  for (const p of PLATFORMS) {
    // app/pc/[storeId]/(main)/goods/[catId]/[id]/page.tsx
    const appFile = join(appDir(p), '[storeId]', `(${def.layout})`, ...page.split('/').filter(Boolean), 'page.tsx')
    const view = join(ROOT, 'src', p, 'pages', name, 'index.tsx')
    const want = def.platforms.includes(p)
    registered.add(appFile)
    if (want) {
      if (!existsSync(appFile)) errors.push(`[${name}] platforms 包含 ${p}，但缺少路由文件 ${rel(appFile)}`)
      else configs[p] = segmentConfig(appFile)
      if (!existsSync(view)) errors.push(`[${name}] platforms 包含 ${p}，但缺少视图 ${rel(view)}`)
    } else {
      if (existsSync(appFile)) errors.push(`[${name}] platforms 不包含 ${p}，但存在 ${rel(appFile)}（请删除，或在路由表里加上 ${p}）`)
      if (existsSync(view)) warns.push(`[${name}] platforms 不包含 ${p}，但存在 ${rel(view)}`)
    }
  }
  if (configs.pc && configs.m && configs.pc !== configs.m) {
    errors.push(`[${name}] PC 和 M 的渲染配置不一致：pc ${configs.pc}；m ${configs.m}`)
  }
}

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : f === 'page.tsx' ? [p] : []
  })
for (const p of PLATFORMS) for (const f of walk(appDir(p))) if (!registered.has(f)) errors.push(`未登记到路由表：${rel(f)}`)

warns.forEach((w) => console.warn('⚠ ', w))
errors.forEach((e) => console.error('✗ ', e))
if (errors.length) process.exit(1)
console.log(`✓ 路由表与文件一致（${Object.keys(routes).length} 个路由）`)
console.table(Object.fromEntries(Object.entries(routes).map(([n, d]) => [n, { cdn: d.cdn, layout: d.layout, pattern: d.pattern, platforms: d.platforms.join(',') }])))
