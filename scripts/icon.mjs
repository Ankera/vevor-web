/**
 * 更新 iconfont 图标：
 *   pnpm icon //at.alicdn.com/t/c/font_3399028_xxxx.css        # 根据项目 id 自动判断 PC / M
 *   pnpm icon m //at.alicdn.com/t/c/font_2751292_xxxx.css      # 也可以手动指定端
 *
 * 做了什么：
 *   1. 下载 iconfont 生成的 CSS 和字体文件（woff2 / woff / ttf）到 src/<端>/icons/，不再依赖 alicdn
 *   2. 改写 CSS：
 *        - 字体名改成 iconfont-<端>，避免 PC / M 两套字体同名冲突
 *        - 所有选择器加上 .pc / .m 前缀，只在本端生效
 *        - 字体地址改成本地相对路径（带内容 hash，更新后浏览器不会用旧缓存）
 *   3. 生成 names.ts：所有图标名的 TS 类型，<Icon name="..."> 写错会直接报错
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import config from '../icons.config.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FORMATS = { woff2: 'woff2', woff: 'woff', ttf: 'truetype' }

function fail(msg) {
  console.error(`✗ ${msg}`)
  console.error('用法：pnpm icon [pc|m] <iconfont css 地址>')
  process.exit(1)
}

// ---------- 解析参数 ----------
const args = process.argv.slice(2).filter((a) => a !== '--')
let [platform, rawUrl] = args.length >= 2 ? args : [undefined, args[0]]
if (!rawUrl) fail('缺少 css 地址')
const url = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl

const projectId = url.match(/font_(\d+)_/)?.[1]
if (!platform) {
  platform = Object.keys(config).find((k) => config[k].projectId === projectId)
  if (!platform) fail(`无法根据项目 id ${projectId ?? '(未识别)'} 判断端，请在 icons.config.mjs 里配置，或手动指定 pc / m`)
}
if (!config[platform]) fail(`未知的端：${platform}`)

const absolute = (u) => new URL(u, url).href // // 开头的地址沿用 CSS 地址的协议

async function download(u, type) {
  const res = await fetch(u)
  if (!res.ok) fail(`下载失败 ${res.status}：${u}`)
  return type === 'text' ? res.text() : Buffer.from(await res.arrayBuffer())
}

// ---------- 下载 CSS ----------
console.log(`→ [${platform}] ${config[platform].name}  ${url}`)
const css = await download(url, 'text')

// ---------- 解析规则（iconfont 的 CSS 是扁平的，没有嵌套） ----------
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2].trim() }))
const fontFace = rules.find((r) => r.selector.startsWith('@font-face'))
if (!fontFace) fail('CSS 里没有找到 @font-face，确认地址是否是 iconfont 的 Font class 链接')

const outDir = join(ROOT, 'src', platform, 'icons')
mkdirSync(outDir, { recursive: true })
for (const f of readdirSync(outDir)) if (/^iconfont\..*\.(woff2?|ttf)$/.test(f)) rmSync(join(outDir, f))

// ---------- 下载字体 ----------
const family = `iconfont-${platform}`
const srcs = []
for (const m of fontFace.body.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)\s*format\(\s*['"]?([\w-]+)['"]?\s*\)/g)) {
  const [, fontUrl, format] = m
  if (fontUrl.startsWith('data:')) {
    srcs.push(`url('${fontUrl}') format('${format}')`)
    continue
  }
  const ext = Object.keys(FORMATS).find((e) => FORMATS[e] === format)
  if (!ext) continue // 只保留 woff2 / woff / ttf
  const buf = await download(absolute(fontUrl), 'binary')
  const hash = createHash('md5').update(buf).digest('hex').slice(0, 8)
  const file = `iconfont.${hash}.${ext}`
  writeFileSync(join(outDir, file), buf)
  srcs.push(`url('./${file}') format('${format}')`)
  console.log(`  ✓ ${file}（${(buf.length / 1024).toFixed(1)} KB）`)
}
if (!srcs.length) fail('@font-face 里没有可用的字体文件')

// ---------- 改写 CSS ----------
const scope = (selector) =>
  selector.split(',').map((s) => `.${platform} ${s.trim()}`).join(', ')
const setFamily = (body) => body.replace(/font-family\s*:\s*[^;!]+?(\s*)(?=[;!]|$)/g, `font-family: "${family}"$1`)

let base = ''
const names = []
const out = [
  `/* 自动生成，请勿手改。更新：pnpm icon ${rawUrl} */`,
  `@font-face {\n  font-family: "${family}";\n  src: ${srcs.join(',\n       ')};\n  font-display: block;\n}`,
]
for (const r of rules) {
  if (r.selector.startsWith('@')) continue
  if (/font-family/.test(r.body) && !base) base = r.selector.replace(/^\./, '').split(/[\s,:]/)[0]
  for (const m of r.selector.matchAll(/\.([\w-]+)::?before/g)) names.push(m[1])
  out.push(`${scope(r.selector)} {\n  ${setFamily(r.body).replace(/;\s*/g, ';\n  ').trim()}\n}`)
}
if (!base) fail('没有找到图标基础类（包含 font-family 的规则）')
writeFileSync(join(outDir, 'iconfont.css'), out.join('\n\n') + '\n')

// ---------- 生成类型 ----------
const unique = [...new Set(names)].sort()
writeFileSync(
  join(outDir, 'names.ts'),
  `// 自动生成，请勿手改。更新：pnpm icon ${rawUrl}
// 来源：${config[platform].name}（项目 ${projectId ?? '-'}），共 ${unique.length} 个图标
export const ICON_BASE = '${base}'

export const ICON_NAMES = [
${unique.map((n) => `  '${n}',`).join('\n')}
] as const

export type IconName = (typeof ICON_NAMES)[number]
`,
)
writeFileSync(
  join(outDir, 'meta.json'),
  JSON.stringify({ platform, project: config[platform].name, projectId, source: rawUrl, count: unique.length, updatedAt: new Date().toISOString() }, null, 2) + '\n',
)

console.log(`✓ 已更新 src/${platform}/icons：${unique.length} 个图标，基础类 .${base}，字体 ${family}`)
