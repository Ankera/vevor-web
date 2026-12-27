import type { GoodsImage } from '@/types/goods'

/**
 * 图片画廊（服务端渲染）。第一张是首屏最大元素（LCP），fetchPriority="high" 且不懒加载；其余懒加载。
 * 图片接入图片 CDN 后，按端给不同尺寸（srcset），见 docs/gap.md。
 * 交互（切换、放大镜、全屏）后续用客户端组件补充。
 */
export function Gallery({ images, thumbs = 6 }: { images: GoodsImage[]; thumbs?: number }) {
  const [first, ...rest] = images
  const more = Math.max(0, rest.length - thumbs)
  return (
    <div className="gallery">
      <div className="gallery-main">
        {first?.url ? (
          // eslint-disable-next-line @next/next/no-img-element -- 图片走图片 CDN，不用 next/image 优化
          <img src={first.url} alt={first.alt} fetchPriority="high" />
        ) : (
          <div className="gallery-placeholder">{first?.alt ?? 'No image'}</div>
        )}
      </div>
      {rest.length > 0 && (
        <ul className="gallery-thumbs">
          {rest.slice(0, thumbs).map((img, i) => (
            <li key={i}>
              {img.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img.url} alt={img.alt} loading="lazy" />
              ) : (
                <div className="gallery-placeholder" aria-label={img.alt} />
              )}
            </li>
          ))}
          {more > 0 && <li className="gallery-more">+{more} More</li>}
        </ul>
      )}
    </div>
  )
}
