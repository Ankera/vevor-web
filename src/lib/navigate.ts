/**
 * 在 JS 里跳转页面（多页站：整页加载）。代替 useRouter().push()。
 *   navigate(href.search('ice'))
 *   navigate(href.home(), { replace: true })   // 不留历史记录（登录成功后等）
 */
export function navigate(path: string, opts: { replace?: boolean } = {}) {
  const url = new URL(path, location.origin).href
  if (opts.replace) location.replace(url)
  else location.assign(url)
}
