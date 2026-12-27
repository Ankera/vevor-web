/**
 * 本地开发：同时启动 PC、M 两个 next dev 进程（对应线上 app_pc、app_m 两组 pod）
 *
 *   pnpm dev          PC → http://localhost:3001   M → http://localhost:3002
 *   pnpm dev:pc       只启动 PC
 *   pnpm dev:m        只启动 M
 *   pnpm dev:all      一个进程两端都服务（按 UA 判断，和拆分前一样），http://localhost:3000
 *
 * 每个进程：
 *   APP_PLATFORM=pc|m    固定只渲染一端，不管浏览器 UA（电脑浏览器打开 3002 直接看 M 版）
 *   NEXT_DIST_DIR=.next-pc|.next-m   各自的构建目录，互不冲突
 * 任意一个进程退出，另一个也会被关闭；Ctrl+C 一起退出。
 */
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const APPS = {
  pc: { port: 3001, color: '\x1b[34m' }, // 蓝
  m: { port: 3002, color: '\x1b[32m' }, // 绿
}
const RESET = '\x1b[0m'

const only = process.argv[2]
if (only && !APPS[only]) {
  console.error(`未知的端：${only}（可选 pc、m）`)
  process.exit(1)
}
const targets = only ? [only] : Object.keys(APPS)
const nextBin = process.env.DEV_NEXT_BIN || createRequire(import.meta.url).resolve('next/dist/bin/next')

const children = []
let exiting = false

function stopAll(code = 0) {
  if (exiting) return
  exiting = true
  for (const c of children) if (c.exitCode === null) c.kill('SIGTERM')
  setTimeout(() => process.exit(code), 500)
}

for (const name of targets) {
  const { port, color } = APPS[name]
  const prefix = `${color}[${name.padEnd(2)}]${RESET} `
  const child = spawn(process.execPath, [nextBin, 'dev', '-p', String(port)], {
    env: { ...process.env, APP_PLATFORM: name, NEXT_DIST_DIR: `.next-${name}`, FORCE_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const pipe = (stream, out) => {
    let buf = ''
    stream.on('data', (chunk) => {
      buf += chunk
      const lines = buf.split('\n')
      buf = lines.pop()
      for (const line of lines) out.write(prefix + line + '\n')
    })
  }
  pipe(child.stdout, process.stdout)
  pipe(child.stderr, process.stderr)
  child.on('exit', (code) => {
    if (!exiting) console.error(`${prefix}进程已退出（code ${code}），关闭其他进程`)
    stopAll(code ?? 1)
  })
  children.push(child)
  console.log(`${prefix}http://localhost:${port}`)
}

process.on('SIGINT', () => stopAll(0))
process.on('SIGTERM', () => stopAll(0))
