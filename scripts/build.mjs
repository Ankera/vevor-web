/**
 * 按环境构建：pnpm build:test / build:pre / build:prod（或 node scripts/build.mjs <env>）
 * 读取 env/<env>.env（构建时配置：APP_ENV、SITE_URL、JAVA_API_BASE_URL、NEXT_PUBLIC_*），再执行 next build。
 * 已经存在的环境变量优先（CI 里可以覆盖）。Dockerfile 里也是用这个脚本。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const ENVS = ['test', 'pre', 'prod']
const name = process.argv[2] || process.env.APP_ENV
if (!ENVS.includes(name)) {
  console.error(`用法：node scripts/build.mjs <${ENVS.join('|')}>（收到：${name ?? '空'}）`)
  process.exit(1)
}

const file = new URL(`../env/${name}.env`, import.meta.url)
if (!existsSync(file)) {
  console.error(`找不到 env/${name}.env`)
  process.exit(1)
}

const vars = {}
for (const line of readFileSync(file, 'utf8').split('\n')) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
  if (m) vars[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
}
const env = { ...vars, ...Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v !== '')) }
env.APP_ENV = name

console.log(`→ 构建环境：${name}（SITE_URL=${env.SITE_URL}）`)
const nextBin = createRequire(import.meta.url).resolve('next/dist/bin/next')
const r = spawnSync(process.execPath, [nextBin, 'build'], { stdio: 'inherit', env })
process.exit(r.status ?? 1)
