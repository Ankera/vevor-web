import 'server-only'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { href } from '@/config/routes'
import { getCategory } from '@/services/category'
import { listGoodsByCategory } from '@/services/goods'

export type CategoryParams = { id: string }

const load = cache(async (id: string) => getCategory(id)) // metadata 和页面共用一次请求

export async function categoryMetadata({ id }: CategoryParams): Promise<Metadata> {
  const category = await load(id)
  if (!category) return {}
  return { title: category.name, alternates: { canonical: href.category(category) } }
}

/** 分类页数据；分类不存在 → 404 */
export async function loadCategoryPage({ id }: CategoryParams) {
  const category = await load(id)
  if (!category) notFound()
  return { category, items: await listGoodsByCategory(id) }
}
