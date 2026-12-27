import 'server-only'
import { env } from '@/config/env'
import { http, HttpError } from '@/lib/request'
import { CATEGORIES } from '@/mocks/data'
import type { Category } from '@/types/goods'

export async function getCategories(): Promise<Category[]> {
  if (env.USE_MOCK) return CATEGORIES
  return http.get<Category[]>('/categories', { next: { revalidate: 3600, tags: ['category:list'] } })
}

export async function getCategory(id: string): Promise<Category | undefined> {
  if (env.USE_MOCK) return CATEGORIES.find((c) => c.id === id)
  return http
    .get<Category>(`/categories/${id}`, { next: { revalidate: 600, tags: [`category:${id}`] } })
    .catch((e) => {
      if (e instanceof HttpError && e.status === 404) return undefined
      throw e
    })
}
