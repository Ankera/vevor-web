import 'server-only'
import type { Metadata } from 'next'
import { getCategories } from '@/services/category'

export const categoriesMetadata: Metadata = { title: 'All Categories' }

export async function loadCategories() {
  return { categories: await getCategories() }
}
