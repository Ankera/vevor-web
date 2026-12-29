import path from 'node:path'
import type { NextConfig } from 'next'
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants'

/**
 * 多 pod 部署要点（详见 docs/pod.md）：
 * 1. 只在 CI 构建一次，所有 pod 用同一个镜像 → buildId / 静态资源一致
 * 2. deploymentId：滚动发布期间新旧版本混跑时，Next 检测到版本不一致会整页刷新，而不是 chunk 404
 * 3. Server Actions 加密密钥由环境变量 NEXT_SERVER_ACTIONS_ENCRYPTION_KEY 统一注入，所有 pod 必须相同
 * 4. 页面/数据缓存放到共享 Redis（cacheHandler，见文件末尾），否则每个 pod 缓存各不相同、revalidate 只生效一个 pod
 */
const GIT_SHA = process.env.GIT_SHA

/** 所有响应都带的安全头（HSTS 建议在 CloudFront 响应头策略里统一加） */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' }, // 防止被别的网站用 iframe 嵌套（点击劫持）
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
]

const nextConfig: NextConfig = {
  output: 'standalone',
  // pnpm dev 同时启动 PC、M 两个开发进程，各用各的目录（.next-pc / .next-m），否则会抢同一个 .next 报锁冲突。
  // 生产构建不设置，仍然是 .next
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false, // 去掉 X-Powered-By: Next.js
  generateBuildId: async () => GIT_SHA ?? null,
  deploymentId: GIT_SHA,


  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },

  images: {
    // 不在 pod 内做图片优化（吃 CPU、每个 pod 各缓存一份），后续改为自定义 loader 走图片 CDN
    unoptimized: true,
  },
}

/**
 * 生产构建 / 运行时：Next 缓存（页面 + 接口数据）交给 cache-handler.mjs。
 * 是否用 Redis 由运行时环境变量 REDIS_CACHE=on|off 决定（在 cache-handler.mjs 里判断），
 * 这里不读开关：standalone 构建会把 next.config 固化进产物，在这里判断就只能重新构建才能切换。
 * cacheMaxMemorySize: 0 关闭每个 pod 自己的内存缓存，避免 pod 之间不一致。
 * 开发时（pnpm dev）不启用，保持 Next 默认行为。详见 docs/build.md 第 17 节。
 */
export default function config(phase: string): NextConfig {
  // 本地想观察 Next 自带的磁盘缓存时，构建和启动都设置
  // NEXT_CACHE_BACKEND=filesystem。线上默认仍走自定义 cacheHandler，可运行时切换 Redis / 内存。
  if (phase === PHASE_DEVELOPMENT_SERVER || process.env.NEXT_CACHE_BACKEND === 'filesystem') return nextConfig
  return {
    ...nextConfig,
    // 绝对路径（next.config.ts 可能按 ESM 加载，不依赖 require）
    cacheHandler: path.join(process.cwd(), 'cache-handler.mjs'),
    cacheMaxMemorySize: 0,
  }
}
