'use client'

/**
 * Modal / Drawer 共用的弹层逻辑：挂载与动画、Portal 容器、焦点管理、Esc、滚动锁定、背景 inert。
 *
 * 动画：打开时先以 data-state="closed" 渲染一帧，下一帧切到 "open"，CSS transition 播放进场；
 *      关闭时切回 "closed"，等动画时长后再卸载。系统开启"减少动态效果"时不播放动画。
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { lockScroll } from './scrollLock'
import { pushOverlay } from './stack'

const FOCUSABLE =
  'a[href],area[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),iframe,[tabindex]:not([tabindex="-1"]),[contenteditable="true"]'

const subscribeNothing = () => () => {}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export type OverlayOptions = {
  open: boolean
  onClose?: () => void
  /** 按 Esc 关闭 */
  keyboard?: boolean
  /** 动画时长（毫秒），与 CSS 保持一致 */
  duration: number
  /** 关闭后仍保留 DOM（里面的表单状态不丢） */
  keepMounted?: boolean
  afterOpen?: () => void
  afterClose?: () => void
  /** 打开后焦点给谁；默认给弹层容器本身（读屏会读出标题） */
  initialFocusRef?: RefObject<HTMLElement | null>
}

export function useOverlay({ open, onClose, keyboard = true, duration, keepMounted, afterOpen, afterClose, initialFocusRef }: OverlayOptions) {
  const isClient = useSyncExternalStore(subscribeNothing, () => true, () => false)
  const [mounted, setMounted] = useState(open)
  const [visible, setVisible] = useState(false)
  const [everOpened, setEverOpened] = useState(open)
  const [container] = useState<HTMLElement | null>(() => {
    if (typeof document === 'undefined') return null
    const el = document.createElement('div')
    el.className = 'vv-portal'
    return el
  })
  const panelRef = useRef<HTMLDivElement>(null)
  const callbacks = useRef({ onClose, afterOpen, afterClose })

  useEffect(() => {
    callbacks.current = { onClose, afterOpen, afterClose }
  })

  // 打开：渲染阶段直接挂载（React 允许在渲染中根据 props 调整 state）
  if (open && !mounted) setMounted(true)
  if (open && !everOpened) setEverOpened(true)

  const rendered = mounted || (Boolean(keepMounted) && everOpened)

  // Portal 容器挂到 <body>
  useLayoutEffect(() => {
    if (!rendered || !container) return
    document.body.appendChild(container)
    return () => {
      container.remove()
    }
  }, [rendered, container])

  // 动画状态机
  useEffect(() => {
    if (!mounted) return
    const ms = prefersReducedMotion() ? 0 : duration
    if (open) {
      let r2 = 0
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setVisible(true))
      })
      const t = setTimeout(() => callbacks.current.afterOpen?.(), ms + 32)
      return () => {
        cancelAnimationFrame(r1)
        cancelAnimationFrame(r2)
        clearTimeout(t)
      }
    }
    const r = requestAnimationFrame(() => setVisible(false))
    const t = setTimeout(() => {
      setMounted(false)
      callbacks.current.afterClose?.()
    }, ms)
    return () => {
      cancelAnimationFrame(r)
      clearTimeout(t)
    }
  }, [open, mounted, duration])

  const active = open && mounted && Boolean(container)

  // Esc（只有最上层响应）+ 背景 inert
  useEffect(() => {
    if (!active || !container) return
    return pushOverlay({
      container,
      onEscape: () => {
        if (keyboard) callbacks.current.onClose?.()
      },
    })
  }, [active, container, keyboard])

  // 滚动锁定
  useEffect(() => {
    if (!active) return
    return lockScroll()
  }, [active])

  // 焦点：打开时移入弹层，Tab 在弹层内循环；关闭时还给打开前的元素
  useEffect(() => {
    if (!active) return
    const panel = panelRef.current
    if (!panel) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const target = initialFocusRef?.current ?? panel.querySelector<HTMLElement>('[data-autofocus]') ?? panel
    target.focus({ preventScroll: true })

    function onKeydown(e: KeyboardEvent) {
      if (e.key !== 'Tab' || !panel) return
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => !el.hasAttribute('inert') && el.getClientRects().length > 0,
      )
      if (!items.length) {
        e.preventDefault()
        panel.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const current = document.activeElement
      if (e.shiftKey && (current === first || current === panel)) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && current === last) {
        e.preventDefault()
        first.focus()
      }
    }
    panel.addEventListener('keydown', onKeydown)
    return () => {
      panel.removeEventListener('keydown', onKeydown)
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true })
    }
  }, [active, initialFocusRef])

  return {
    /** 是否渲染（客户端 + 已挂载或保留 DOM） */
    shouldRender: isClient && rendered && Boolean(container),
    /** 关闭后保留的 DOM 需要 hidden */
    hidden: !mounted,
    /** data-state 的值 */
    state: (visible && open ? 'open' : 'closed') as 'open' | 'closed',
    container,
    panelRef,
  }
}
