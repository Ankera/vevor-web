import { clientHttp } from '@/lib/request/client'

export const searchApi = {
  /**
   * 联想词。cancelKey 固定：输入 i → ic → ice 时参数不同，但只关心最后一次，前面的全部取消。
   * 同时避免慢请求后返回、覆盖掉新结果（竞态）。
   */
  suggest: (q: string) => clientHttp.get<string[]>('/search/suggest', { params: { q }, cancelKey: 'search-suggest' }),
}
