/** 表单校验（两端共用；服务端 Server Action 里也要再校验一次） */

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim())

/** 密码：8~32 位，至少包含字母和数字 */
export const isStrongPassword = (s: string) => /^(?=.*[A-Za-z])(?=.*\d).{8,32}$/.test(s)

export const isEmpty = (v: unknown) =>
  v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0)
