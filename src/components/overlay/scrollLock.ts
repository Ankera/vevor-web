/** 锁定页面滚动（引用计数：多个弹层叠加时，最后一个关闭才解锁）；补上滚动条宽度，页面不会左右跳 */
let count = 0
let saved = { overflow: '', paddingRight: '' }

export function lockScroll(): () => void {
  if (count++ === 0) {
    const body = document.body
    saved = { overflow: body.style.overflow, paddingRight: body.style.paddingRight }
    const scrollbar = window.innerWidth - document.documentElement.clientWidth
    body.style.overflow = 'hidden'
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`
  }
  let released = false
  return () => {
    if (released) return
    released = true
    if (--count === 0) {
      document.body.style.overflow = saved.overflow
      document.body.style.paddingRight = saved.paddingRight
    }
  }
}
