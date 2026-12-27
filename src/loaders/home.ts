import 'server-only'
import { getCategories } from '@/services/category'
import { listGoods } from '@/services/goods'

/** 首页数据（两端共用） */
export async function loadHome() {
  const [categories, goods] = await Promise.all([getCategories(), listGoods()])
  return { categories, goods }
}
