/** 记录最近一次点击位置：Modal 打开时从点击处"放大"出来（参考 antd） */
let last: { x: number; y: number; t: number } | null = null

if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerdown',
    (e) => {
      last = { x: e.clientX, y: e.clientY, t: Date.now() }
    },
    true,
  )
}

/** 500ms 内的点击才算"由这次点击打开"；键盘打开时返回 null（从中心放大） */
export function recentPointer(): { x: number; y: number } | null {
  return last && Date.now() - last.t < 500 ? { x: last.x, y: last.y } : null
}
