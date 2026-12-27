// 让 node:test 认识 tsconfig 里的 @/ 别名和省略 .ts 后缀的相对引用
import { register } from 'node:module'

const ROOT = new URL('../', import.meta.url).href
register(
  'data:text/javascript,' +
    encodeURIComponent(`
      import { existsSync } from 'node:fs'
      import { fileURLToPath } from 'node:url'
      const tryTs = (b) => existsSync(fileURLToPath(b + '.ts')) ? b + '.ts' : b + '/index.ts'
      export async function resolve(spec, ctx, next) {
        if (spec.startsWith('next/') && !spec.slice(5).includes('/') && !spec.endsWith('.js')) return next(spec + '.js', ctx) // next/server → next/server.js
        if (spec.startsWith('@/')) return next(tryTs(${JSON.stringify(ROOT)} + 'src/' + spec.slice(2)), ctx)
        if (spec.startsWith('.') && ctx.parentURL?.endsWith('.ts') && !/\\.(ts|mjs|js)$/.test(spec)) return next(tryTs(new URL(spec, ctx.parentURL).href), ctx)
        return next(spec, ctx)
      }`),
)
