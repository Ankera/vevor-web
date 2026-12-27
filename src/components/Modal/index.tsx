'use client'

/**
 * 对话框（参考 antd Modal）
 *
 *   <Modal open={open} title="Remove item" onClose={() => setOpen(false)} onOk={remove} okText="Remove">
 *     Are you sure?
 *   </Modal>
 *
 * - 不传 onOk 且不传 footer：没有底部按钮；footer={null} 强制不显示；footer 也可以自定义
 * - onOk 返回 Promise 时，确定按钮自动 loading，完成后由调用方决定是否关闭
 * - 动画：遮罩淡入；对话框从点击位置放大进场（键盘打开则从中心），关闭时缩小淡出
 *
 * 无障碍：
 *   role="dialog" aria-modal="true"；aria-labelledby 指向标题、aria-describedby 指向内容
 *   打开时焦点移入对话框，Tab 只在对话框内循环；Esc 关闭；关闭后焦点回到打开它的按钮
 *   背景内容设为 inert（读屏、键盘都无法访问）；页面滚动锁定
 *   没有 title 时必须传 aria-label
 */
import { useId, useLayoutEffect, useState, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/form/Button'
import { recentPointer } from '@/components/overlay/pointer'
import { useOverlay } from '@/components/overlay/useOverlay'

export type ModalProps = {
  open: boolean
  onClose?: () => void
  title?: ReactNode
  children?: ReactNode
  footer?: ReactNode | null
  onOk?: () => void | Promise<void>
  okText?: ReactNode
  cancelText?: ReactNode
  confirmLoading?: boolean
  /** 数字为 px；默认由各端 CSS 变量 --vv-modal-width 决定 */
  width?: number | string
  centered?: boolean
  closable?: boolean
  maskClosable?: boolean
  keyboard?: boolean
  keepMounted?: boolean
  afterOpen?: () => void
  afterClose?: () => void
  initialFocusRef?: RefObject<HTMLElement | null>
  className?: string
  'aria-label'?: string
}

const DURATION = 300

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  onOk,
  okText = 'OK',
  cancelText = 'Cancel',
  confirmLoading,
  width,
  centered,
  closable = true,
  maskClosable = true,
  keyboard = true,
  keepMounted,
  afterOpen,
  afterClose,
  initialFocusRef,
  className,
  'aria-label': ariaLabel,
}: ModalProps) {
  const titleId = useId()
  const bodyId = useId()
  const [okLoading, setOkLoading] = useState(false)
  const [downOnWrap, setDownOnWrap] = useState(false)
  const { shouldRender, hidden, state, container, panelRef } = useOverlay({
    open,
    onClose,
    keyboard,
    duration: DURATION,
    keepMounted,
    afterOpen,
    afterClose,
    initialFocusRef,
  })

  // 从点击位置放大：在进场动画开始前设置 transform-origin
  useLayoutEffect(() => {
    const el = panelRef.current
    if (!open || !el) return
    const p = recentPointer()
    if (!p) {
      el.style.transformOrigin = ''
      return
    }
    const rect = el.getBoundingClientRect()
    el.style.transformOrigin = `${p.x - rect.left}px ${p.y - rect.top}px`
  }, [open, shouldRender, panelRef])

  if (!shouldRender || !container) return null
  if (process.env.NODE_ENV !== 'production' && !title && !ariaLabel) {
    console.warn('[Modal] 没有 title 时请传 aria-label，读屏软件需要对话框名称')
  }

  async function handleOk() {
    if (!onOk) return
    setOkLoading(true)
    try {
      await onOk()
    } finally {
      setOkLoading(false)
    }
  }

  // 只有在遮罩区域按下并松开才关闭（避免在对话框里拖选文字、松手在外面时误关）
  function onWrapMouseDown(e: MouseEvent) {
    setDownOnWrap(e.target === e.currentTarget)
  }
  function onWrapClick(e: MouseEvent) {
    if (maskClosable && downOnWrap && e.target === e.currentTarget) onClose?.()
  }

  const defaultFooter = onOk ? (
    <>
      <Button onClick={onClose}>{cancelText}</Button>
      <Button variant="primary" loading={confirmLoading ?? okLoading} onClick={handleOk}>
        {okText}
      </Button>
    </>
  ) : null
  const footerNode = footer === undefined ? defaultFooter : footer

  return createPortal(
    <div className="vv-overlay-root vv-modal-root" data-state={state} hidden={hidden}>
      <div className="vv-mask" aria-hidden="true" />
      <div className={['vv-modal-wrap', centered && 'is-centered'].filter(Boolean).join(' ')} onMouseDown={onWrapMouseDown} onClick={onWrapClick}>
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          aria-label={title ? undefined : ariaLabel}
          aria-describedby={bodyId}
          tabIndex={-1}
          className={['vv-modal', className].filter(Boolean).join(' ')}
          style={width !== undefined ? { width: typeof width === 'number' ? `${width}px` : width } : undefined}
        >
          {(title || closable) && (
            <div className="vv-modal-header">
              {title && (
                <h2 id={titleId} className="vv-modal-title">
                  {title}
                </h2>
              )}
              {closable && (
                <button type="button" className="vv-overlay-close" aria-label="Close" onClick={onClose}>
                  <span aria-hidden="true">×</span>
                </button>
              )}
            </div>
          )}
          <div id={bodyId} className="vv-modal-body">
            {children}
          </div>
          {footerNode && <div className="vv-modal-footer">{footerNode}</div>}
        </div>
      </div>
    </div>,
    container,
  )
}
