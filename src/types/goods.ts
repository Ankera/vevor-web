export type Category = { id: string; slug: string; name: string }

/** 列表用的商品（卡片、搜索结果、分类列表） */
export type Goods = { id: string; slug: string; title: string; price: number; category: Category }

export type Stock = { id: string; available: number; updatedAt: string }

/** 商品链接需要的最少字段（href.goods 用） */
export type GoodsRef = Pick<Goods, 'id' | 'slug' | 'category'>

export type GoodsImage = { url: string; alt: string; width?: number; height?: number; video?: boolean }

/**
 * 规格选择（颜色、油箱容量…）。
 * 线上每个选项都是**另一个商品**（不同的 -p_ id，分类也可能不同），点击 = 跳到那个商品页，
 * 所以不需要 ?sku= 参数，缓存和多页站都不受影响。
 */
export type VariantGroup = {
  name: string
  options: Array<{ label: string; selected: boolean; available: boolean; goods: GoodsRef }>
}

/** 商品详情（详情页用）。字段按线上页面整理，接口评审时以 Java 为准 */
export type GoodsDetail = Goods & {
  /** 商品编码（页面上显示并可复制，如 26NKCYJRQFCKJ54FL001V1），问答、说明书接口用它 */
  skuCode: string
  brand: string
  /** SEO 标题、描述：线上与 H1 不同，由 Java 单独提供；没有时用 title */
  seoTitle?: string
  seoDescription?: string
  currency: string
  originalPrice?: number
  badges: string[]
  images: GoodsImage[]
  rating?: { value: number; count: number; distribution: Record<1 | 2 | 3 | 4 | 5, number>; summary?: string }
  variants: VariantGroup[]
  /** Features & Details 卖点列表 */
  bullets: string[]
  /** 规格参数（前几项显示在首屏，全部在 About this item） */
  specs: Array<{ name: string; value: string }>
  /** 富文本描述：Java 返回的 HTML，渲染前必须清洗（utils/html.ts sanitizeHtml） */
  descriptionHtml: string
  /** 面包屑：从顶级分类到当前分类 */
  breadcrumb: Category[]
  manuals: Array<{ name: string; url: string }>
  qa: { count: number; top: Array<{ q: string; a: string }> }
  /** 是否有货（用于结构化数据；实时库存仍在浏览器里请求） */
  inStock: boolean
}
