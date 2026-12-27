import type { Platform } from '@/lib/platform'

/** 开发阶段用来一眼看出当前渲染的是哪一端 */
export function PlatformBadge({ platform }: { platform: Platform }) {
  return <span className={`badge badge-${platform}`}>{platform === 'pc' ? 'PC' : 'M'}</span>
}
