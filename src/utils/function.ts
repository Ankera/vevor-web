/** 函数工具：多用于客户端组件（搜索联想、滚动监听等） */

export function debounce<A extends unknown[]>(fn: (...args: A) => void, wait = 300) {
  let t: ReturnType<typeof setTimeout> | undefined
  const debounced = (...args: A) => {
    clearTimeout(t)
    t = setTimeout(() => fn(...args), wait)
  }
  debounced.cancel = () => clearTimeout(t)
  return debounced
}

export function throttle<A extends unknown[]>(fn: (...args: A) => void, wait = 200) {
  let last = 0
  return (...args: A) => {
    const now = Date.now()
    if (now - last >= wait) {
      last = now
      fn(...args)
    }
  }
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
