import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

/**
 * 目录边界（核心约定）：
 *   pc/  不能引用 m/
 *   m/   不能引用 pc/
 *   app/pc 不能引用 m/，app/m 不能引用 pc/
 *   公共目录（components / loaders / services / utils / types …）不能引用 pc/ 或 m/
 * 两端都要用的东西，挪到公共目录，而不是互相引用或复制。
 */
/**
 * 多页站（MPA）约定：页面跳转一律整页加载，不用 Next 的客户端路由（原因见 docs/mpa.md）
 *   链接 → @/components/Link（输出普通 <a>）
 *   JS 跳转 → navigate()（@/lib/navigate）
 */
const MPA_PATHS = [
  { name: 'next/link', message: '多页站不用 next/link，请用 @/components/Link（输出普通 <a>，整页加载）。见 docs/mpa.md' },
  { name: 'next/form', message: 'next/form 是客户端跳转，请用普通 <form>。见 docs/mpa.md' },
  {
    name: 'next/navigation',
    importNames: ['useRouter'],
    message: '多页站不用 useRouter().push()，请用 navigate()（@/lib/navigate）。见 docs/mpa.md',
  },
]

const forbid = (...dirs) => ({
  'no-restricted-imports': [
    'error',
    {
      paths: MPA_PATHS,
      patterns: dirs.map((d) => ({
        group: [`@/${d}`, `@/${d}/*`, `**/${d}/*`], // 同时拦截相对路径 ../../m/xxx
        message: `不允许引用 @/${d}：两端共用的代码请放到公共目录（components / services / utils / types）`,
      })),
    },
  ],
})

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  { files: ['src/**'], rules: forbid() }, // 全局：MPA 约定
  // 我们的 <Link> 就是有意输出普通 <a>
  { files: ['src/**'], rules: { '@next/next/no-html-link-for-pages': 'off' } },
  { files: ['src/pc/**', 'src/app/pc/**'], rules: forbid('m') },
  { files: ['src/m/**', 'src/app/m/**'], rules: forbid('pc') },
  {
    files: ['src/config/**', 'src/loaders/**', 'src/lib/**', 'src/apis/**', 'src/mocks/**', 'src/components/**', 'src/services/**', 'src/utils/**', 'src/types/**', 'src/hooks/**', 'src/stores/**'],
    rules: forbid('pc', 'm'),
  },
  globalIgnores(['.next/**', '.next-*/**', 'node_modules/**', 'next-env.d.ts', '.github/**']),
])
