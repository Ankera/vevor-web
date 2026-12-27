import { clientHttp } from '@/lib/request/client'

export const cartApi = {
  count: () => clientHttp.get<{ count: number }>('/cart/count'),
  add: (goodsId: string, qty = 1) => clientHttp.post<{ count: number }>('/cart', { goodsId, qty }),
}
