/**
 * 弹层栈：同时打开多个弹层（例如 Drawer 里再弹 Modal）时，只有最上面的那个：
 *   - 响应 Esc
 *   - 可以被键盘、读屏软件访问：<body> 下其他元素全部设为 inert（不可聚焦、读屏跳过）
 */
type Entry = { container: HTMLElement; onEscape: () => void }

const stack: Entry[] = []
let listening = false

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented) return
  const top = stack[stack.length - 1]
  if (!top) return
  e.stopPropagation()
  top.onEscape()
}

function applyInert() {
  const top = stack[stack.length - 1]?.container
  for (const el of Array.from(document.body.children)) {
    if (!(el instanceof HTMLElement)) continue
    const shouldInert = Boolean(top) && el !== top && !el.hasAttribute('data-vv-keep-alive')
    if (shouldInert && !el.inert) {
      el.inert = true
      el.dataset.vvInert = '1' // 只还原自己设置过的
    } else if (!shouldInert && el.dataset.vvInert) {
      el.inert = false
      delete el.dataset.vvInert
    }
  }
}

export function pushOverlay(entry: Entry): () => void {
  stack.push(entry)
  if (!listening) {
    document.addEventListener('keydown', onKeydown)
    listening = true
  }
  applyInert()
  return () => {
    const i = stack.indexOf(entry)
    if (i >= 0) stack.splice(i, 1)
    applyInert()
    if (!stack.length) {
      document.removeEventListener('keydown', onKeydown)
      listening = false
    }
  }
}
