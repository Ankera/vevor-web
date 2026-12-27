import { Link } from '@/components/Link'
import { StockStatus } from '@/components/StockStatus'
import { AddToCart } from '@/components/goods/AddToCart'
import { Breadcrumb } from '@/components/goods/Breadcrumb'
import { Description } from '@/components/goods/Description'
import { Gallery } from '@/components/goods/Gallery'
import { PriceTag } from '@/components/goods/PriceTag'
import { Rating } from '@/components/goods/Rating'
import { SkuCopy } from '@/components/goods/SkuCopy'
import { Variants } from '@/components/goods/Variants'
import { href } from '@/config/routes'
import type { GoodsDetail } from '@/types/goods'

/**
 * PC 商品详情（结构参照线上页面）：
 *   面包屑 → 左：图片画廊 ｜ 中：标题、评分、价格、规格选择、卖点、主要参数 ｜ 右：购买框（库存 CSR、加购 CSR）
 *   → 锚点导航 → 评价摘要 → About this item（全部参数 + 富文本描述 + 说明书）→ 问答 → 推荐（CSR，待补）
 * 服务端渲染的都是"所有人一样"的内容；库存、加购、推荐、浏览记录在浏览器里请求。
 */
export default function Goods({ goods }: { goods: GoodsDetail }) {
  const reviewsHref = href.reviews(goods)
  return (
    <article className="goods">
      <Breadcrumb items={goods.breadcrumb} />

      <div className="goods-top">
        <Gallery images={goods.images} />

        <div className="goods-info">
          <SkuCopy sku={goods.skuCode} />
          {goods.badges.map((b) => (
            <span key={b} className="goods-badge">{b}</span>
          ))}
          <h1 className="goods-title">{goods.title}</h1>
          {goods.rating && <Rating value={goods.rating.value} count={goods.rating.count} href={reviewsHref} />}
          <PriceTag price={goods.price} originalPrice={goods.originalPrice} currency={goods.currency} />
          <Variants groups={goods.variants} />

          {goods.bullets.length > 0 && (
            <section aria-labelledby="features">
              <h2 id="features">Features &amp; Details</h2>
              <ul className="goods-bullets">
                {goods.bullets.map((b) => <li key={b}>{b}</li>)}
              </ul>
            </section>
          )}
          {goods.specs.length > 0 && (
            <section aria-labelledby="spec-short">
              <h2 id="spec-short">Product specification</h2>
              <dl className="goods-specs">
                {goods.specs.slice(0, 6).map((s) => (
                  <div key={s.name}><dt>{s.name}</dt><dd>{s.value}</dd></div>
                ))}
              </dl>
              <a href="#about">View all specifications</a>
            </section>
          )}
        </div>

        <aside className="goods-buy" aria-label="Buy box">
          <PriceTag price={goods.price} currency={goods.currency} />
          <p><StockStatus id={goods.id} /></p>
          <p className="meta">Protection plan（1 / 2 / 3-Year）：待接入</p>
          <AddToCart goodsId={goods.id} block />
          <p className="meta">Security &amp; Privacy · FREE Returns · Professional Service</p>
        </aside>
      </div>

      <nav className="goods-anchors" aria-label="Sections">
        <a href="#reviews">Reviews</a> <a href="#about">About this item</a> <a href="#qa">Questions and Answers</a>
      </nav>

      {goods.rating && (
        <section id="reviews" aria-labelledby="reviews-title" className="goods-section">
          <h2 id="reviews-title">Reviews</h2>
          <p><strong>{goods.rating.value.toFixed(1)}</strong> out of 5 · {goods.rating.count} reviews</p>
          <ul className="rating-dist">
            {([5, 4, 3, 2, 1] as const).map((n) => (
              <li key={n}>
                <Link href={`${reviewsHref}?rate=${n}`}>{n} Stars {goods.rating!.distribution[n]}%</Link>
              </li>
            ))}
          </ul>
          {goods.rating.summary && (
            <p className="meta">Customers say: {goods.rating.summary}（AI-generated from customer reviews）</p>
          )}
          <p className="meta">评价列表在浏览器里加载（待补）</p>
          <Link href={reviewsHref}>See all {goods.rating.count} reviews</Link>
        </section>
      )}

      <section id="about" aria-labelledby="about-title" className="goods-section">
        <h2 id="about-title">About this item</h2>
        <dl className="goods-specs">
          {goods.specs.map((s) => (
            <div key={s.name}><dt>{s.name}</dt><dd>{s.value}</dd></div>
          ))}
        </dl>
        <Description html={goods.descriptionHtml} />
        {goods.manuals.length > 0 && (
          <>
            <h3>Product guides and documents</h3>
            <ul>{goods.manuals.map((m) => <li key={m.name}><Link href={m.url}>{m.name}</Link></li>)}</ul>
          </>
        )}
      </section>

      <section id="qa" aria-labelledby="qa-title" className="goods-section">
        <h2 id="qa-title">Questions and Answers ({goods.qa.count})</h2>
        <dl>
          {goods.qa.top.map((x) => (
            <div key={x.q}><dt>Q: {x.q}</dt><dd>A: {x.a}</dd></div>
          ))}
        </dl>
        <Link href={href.goodsFaq(goods.skuCode)}>See all questions</Link>
      </section>

      <section className="goods-section" aria-label="Recommendations">
        <p className="meta">推荐（Compare with similar items / Also bought / Best sellers / Also viewed / Browsing history）：浏览器里加载，待补</p>
      </section>
    </article>
  )
}
