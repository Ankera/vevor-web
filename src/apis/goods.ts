import { clientHttp } from '@/lib/request/client'
import type { Stock } from '@/types/goods'

export const goodsApi = {
  getStock: (id: string) => clientHttp.get<Stock>('/goods/stock', { params: { id } }),
}
