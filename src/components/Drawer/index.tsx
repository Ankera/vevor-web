'use client'

/**
 * 抽屉（参考 antd Drawer）
 *
 *   <Drawer open={open} placement="right" title="Filters" onClose={() => setOpen(false)}
 *     footer={<Button variant="primary" block onClick={apply}>Apply</Button>}>
 *     …
 *   </Drawer>
 *
 * placement：left | right（默认）| top | bottom
 * size：left/right 时是宽度，top/bottom 时是高度；数字为 px；默认由各端 CSS 变量决定
 * 动画：遮罩淡入，面板从对应方向滑入（0.3s ease-out-quint），关闭时滑出
 *
 * 无障碍：同 Modal（role="dialog"、aria-modal、焦点管理、Esc、背景 inert、滚动锁定）
 */
import { useId, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useOverlay } from '@/components/overlay/useOverlay'

export type DrawerPlacement = 'left' | 'right' | 'top' | 'bottom'

export type DrawerProps = {
  open: boolean
  onClose?: () => void
  placement?: DrawerPlacement
  size?: number | string
  title?: ReactNode
  /** 标题栏右侧的额外操作 */
  extra?: ReactNode
  footer?: ReactNode
  children?: ReactNode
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

export function Drawer({
  open,
  onClose,
  placement = 'right',
  size,
  title,
  extra,
  footer,
  children,
  closable = true,
  maskClosable = true,
  keyboard = true,
  keepMounted,
  afterOpen,
  afterClose,
  initialFocusRef,
  className,
  'aria-label': ariaLabel,
}: DrawerProps) {
  const titleId = useId()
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

  if (!shouldRender || !container) return null
  if (process.env.NODE_ENV !== 'production' && !title && !ariaLabel) {
    console.warn('[Drawer] 没有 title 时请传 aria-label，读屏软件需要对话框名称')
  }

  const horizontal = placement === 'left' || placement === 'right'
  const sizeValue = size === undefined ? undefined : typeof size === 'number' ? `${size}px` : size
  const style = sizeValue ? (horizontal ? { width: sizeValue } : { height: sizeValue }) : undefined

  return createPortal(
    <div className="vv-overlay-root vv-drawer-root" data-state={state} hidden={hidden}>
      {/* 遮罩只负责鼠标点击关闭；键盘用户用 Esc 或关闭按钮 */}
      <div className="vv-mask" aria-hidden="true" onClick={maskClosable ? onClose : undefined} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : ariaLabel}
        tabIndex={-1}
        data-placement={placement}
        className={['vv-drawer-panel', className].filter(Boolean).join(' ')}
        style={style}
      >
        {(title || closable || extra) && (
          <div className="vv-drawer-header">
            {closable && (
              <button type="button" className="vv-overlay-close" aria-label="Close" onClick={onClose}>
                <span aria-hidden="true">×</span>
              </button>
            )}
            {title && (
              <h2 id={titleId} className="vv-drawer-title">
                {title}
              </h2>
            )}
            {extra && <div className="vv-drawer-extra">{extra}</div>}
          </div>
        )}
        <div className="vv-drawer-body">{children}</div>
        {footer && <div className="vv-drawer-footer">{footer}</div>}
      </div>
    </div>,
    container,
  )
}
