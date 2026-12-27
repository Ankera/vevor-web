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
 * M 商品详情：单列，内容与 PC 相同（SEO 一致），底部固定加购栏。
 */
export default function Goods({ goods }: { goods: GoodsDetail }) {
  const reviewsHref = href.reviews(goods)
  return (
    <article className="goods">
      <Gallery images={goods.images} thumbs={0} />
      <div className="goods-info">
        {goods.badges.map((b) => (
          <span key={b} className="goods-badge">{b}</span>
        ))}
        <PriceTag price={goods.price} originalPrice={goods.originalPrice} currency={goods.currency} />
        <h1 className="goods-title">{goods.title}</h1>
        {goods.rating && <Rating value={goods.rating.value} count={goods.rating.count} href={reviewsHref} />}
        <SkuCopy sku={goods.skuCode} />
        <p><StockStatus id={goods.id} /></p>
        <Variants groups={goods.variants} />
      </div>

      {goods.bullets.length > 0 && (
        <section className="goods-section" aria-labelledby="features">
          <h2 id="features">Features &amp; Details</h2>
          <ul className="goods-bullets">{goods.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
        </section>
      )}

      {goods.rating && (
        <section className="goods-section" aria-labelledby="reviews-title">
          <h2 id="reviews-title">Reviews ({goods.rating.count})</h2>
          {goods.rating.summary && <p className="meta">Customers say: {goods.rating.summary}</p>}
          <Link href={reviewsHref}>See all reviews</Link>
        </section>
      )}

      <section className="goods-section" aria-labelledby="about-title">
        <h2 id="about-title">About this item</h2>
        <dl className="goods-specs">
          {goods.specs.map((s) => (
            <div key={s.name}><dt>{s.name}</dt><dd>{s.value}</dd></div>
          ))}
        </dl>
        <Description html={goods.descriptionHtml} />
      </section>

      <section className="goods-section" aria-labelledby="qa-title">
        <h2 id="qa-title">Questions and Answers ({goods.qa.count})</h2>
        <Link href={href.goodsFaq(goods.skuCode)}>See all questions</Link>
      </section>

      <Breadcrumb items={goods.breadcrumb} />

      {/* 底部固定加购栏（M 端没有 TabBar 遮挡，交易布局之外的页面需要给 TabBar 留位置） */}
      <div className="goods-sticky-buy">
        <AddToCart goodsId={goods.id} block />
      </div>
    </article>
  )
}
