import { clientHttp } from '@/lib/request/client'

/** 登录 / 退出（浏览器端）。token 由 BFF 写进 httpOnly cookie，这里拿不到也不需要拿 */
export const authApi = {
  login: (email: string, password: string) => clientHttp.post<{ loggedIn: boolean }>('/auth/login', { email, password }),
  logout: () => clientHttp.post<{ loggedIn: boolean }>('/auth/logout'),
}
