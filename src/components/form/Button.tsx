'use client'

/**
 * 按钮
 *   <Button variant="primary" onClick={…}>Add to cart</Button>
 *   <Button type="submit" variant="primary" block>Sign in</Button>   // 在 Form 里提交中会自动 loading
 *   <Button variant="text" icon={<Icon name="…" />} aria-label="Close" />  // 只有图标时必须写 aria-label
 *
 * 默认 type="button"（原生默认是 submit，放在表单里容易误提交）。
 * 无障碍：
 *   - loading 时用 aria-disabled + aria-busy，而不是 disabled：按钮保留焦点，读屏软件知道"正在处理"
 *   - :focus-visible 有明显的焦点框（键盘用户可见，鼠标点击不出现）
 */
import { useContext, type ButtonHTMLAttributes, type MouseEvent, type ReactNode, type Ref } from 'react'
import { FormContext } from './context'

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  type?: 'button' | 'submit' | 'reset'
  variant?: 'primary' | 'default' | 'text' | 'link' | 'danger'
  size?: 'small' | 'middle' | 'large'
  block?: boolean
  loading?: boolean
  icon?: ReactNode
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  type = 'button',
  variant = 'default',
  size = 'middle',
  block,
  loading,
  icon,
  disabled,
  className,
  children,
  onClick,
  ref,
  ...rest
}: ButtonProps) {
  const form = useContext(FormContext)
  const isLoading = loading ?? (type === 'submit' && Boolean(form?.submitting))
  const isDisabled = disabled || (type === 'submit' && form?.disabled)

  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    if (isLoading) {
      e.preventDefault()
      return
    }
    onClick?.(e)
  }

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-disabled={isLoading || undefined}
      aria-busy={isLoading || undefined}
      onClick={handleClick}
      className={[
        'vv-btn',
        `vv-btn-${variant}`,
        size !== 'middle' && `vv-btn-${size}`,
        block && 'vv-btn-block',
        isLoading && 'is-loading',
        !children && icon && 'vv-btn-icon-only',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {isLoading ? <span className="vv-btn-spinner" aria-hidden="true" /> : icon && <span className="vv-btn-icon" aria-hidden="true">{icon}</span>}
      {children && <span>{children}</span>}
    </button>
  )
}
