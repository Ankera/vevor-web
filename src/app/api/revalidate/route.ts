import { revalidatePath, revalidateTag } from 'next/cache'
import type { NextRequest } from 'next/server'
import { env } from '@/config/env'

/**
 * 按需刷新缓存：Java / 运营后台在数据变更后调用。
 *
 *   POST /api/revalidate
 *   Header: x-revalidate-secret: <REVALIDATE_SECRET>
 *   Body:   { "tags": ["goods:010918716540", "category:10321"], "paths": ["/"], "mode": "immediate" }
 *
 * tags 与 services 里 fetch 的 next.tags 对应：
 *   goods:<id>  goods:list  category:<id>  category:list
 * mode：
 *   immediate（默认）下一次请求就拿新数据，适合改价、下架
 *   stale     先继续返回旧缓存，后台再更新，适合不着急的内容
 *
 * 多 pod：缓存存在 Redis（cacheHandler）时，请求落到任意一个 pod 都对全部 pod 生效。
 * 注意：这里只刷新 Next 的缓存，CloudFront 上的缓存按 s-maxage 自然过期（页面 s-maxage 设得较短）。
 */
export async function POST(req: NextRequest) {
  if (!env.REVALIDATE_SECRET || req.headers.get('x-revalidate-secret') !== env.REVALIDATE_SECRET) {
    return Response.json({ code: 401, message: 'Unauthorized', data: null }, { status: 401 })
  }   

  const body = await req.json().catch(() => ({}))
  const tags: unknown[] = Array.isArray(body.tags) ? body.tags : []
  const paths: unknown[] = Array.isArray(body.paths) ? body.paths : []
  const profile = body.mode === 'stale' ? 'max' : { expire: 0 }

  const okTags = tags.filter((t): t is string => typeof t === 'string' && /^[\w:.-]{1,128}$/.test(t))
  const okPaths = paths.filter((p): p is string => typeof p === 'string' && p.startsWith('/'))
  okTags.forEach((t) => revalidateTag(t, profile))
  // 页面路径要用内部路径（两端各刷一次），例如 "/" → /pc、/m
  okPaths.forEach((p) => ['pc', 'm'].forEach((pf) => revalidatePath(`/${pf}${p === '/' ? '' : p}`)))

  return Response.json(
    { code: 0, message: 'ok', data: { tags: okTags, paths: okPaths, mode: body.mode === 'stale' ? 'stale' : 'immediate' } },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
