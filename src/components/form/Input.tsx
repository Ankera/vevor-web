'use client'

/**
 * 输入框
 *   <Input value={v} onChange={setV} />                       // onChange 直接拿到字符串（不是事件）
 *   <Input type="password" />                                 // 自带"显示/隐藏密码"按钮
 *   <Input allowClear prefix={<Icon name="…" />} maxLength={50} showCount />
 *
 * 在 Form.Item 里不用传 value / onChange，由 Form 注入。
 * 无障碍：
 *   - 清除、显示密码都是真正的 <button>，有 aria-label；显示密码按钮用 aria-pressed 表示状态
 *   - 前后缀图标 aria-hidden
 *   - 错误状态由 Form.Item 注入 aria-invalid / aria-describedby
 */
import { useCallback, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react'

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange' | 'size' | 'prefix'> & {
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  prefix?: ReactNode
  suffix?: ReactNode
  allowClear?: boolean
  showCount?: boolean
  size?: 'small' | 'middle' | 'large'
  ref?: Ref<HTMLInputElement>
}

export function Input(props: InputProps) {
  const {
    value,
    defaultValue = '',
    onChange,
    prefix,
    suffix,
    allowClear,
    showCount,
    size = 'middle',
    type = 'text',
    className,
    disabled,
    maxLength,
    ref,
    ...rest
  } = props
  // 受控：props 里出现了 value（Form.Item 总会注入），否则内部自己管
  const controlled = 'value' in props
  const [inner, setInner] = useState(defaultValue)
  const current = controlled ? (value ?? '') : inner
  const [showPassword, setShowPassword] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const setRefs = useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node
      if (typeof ref === 'function') ref(node)
      else if (ref) (ref as { current: HTMLInputElement | null }).current = node
    },
    [ref],
  )

  function change(v: string) {
    if (!controlled) setInner(v)
    onChange?.(v)
  }

  const isPassword = type === 'password'
  const invalid = rest['aria-invalid'] === true || rest['aria-invalid'] === 'true'

  return (
    <span
      className={['vv-input', size !== 'middle' && `vv-input-${size}`, invalid && 'is-invalid', disabled && 'is-disabled', className]
        .filter(Boolean)
        .join(' ')}
    >
      {prefix && <span className="vv-input-affix" aria-hidden="true">{prefix}</span>}
      <input
        ref={setRefs}
        type={isPassword && showPassword ? 'text' : type}
        value={current}
        disabled={disabled}
        maxLength={maxLength}
        onChange={(e) => change(e.target.value)}
        {...rest}
      />
      {allowClear && current && !disabled && (
        <button
          type="button"
          className="vv-input-clear"
          aria-label="Clear"
          onClick={() => {
            change('')
            inputRef.current?.focus()
          }}
        >
          ×
        </button>
      )}
      {isPassword && (
        <button
          type="button"
          className="vv-input-toggle"
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          aria-pressed={showPassword}
          disabled={disabled}
          onClick={() => setShowPassword((s) => !s)}
        >
          {showPassword ? 'Hide' : 'Show'}
        </button>
      )}
      {showCount && maxLength !== undefined && (
        <span className="vv-input-count" aria-hidden="true">
          {current.length}/{maxLength}
        </span>
      )}
      {suffix && <span className="vv-input-affix" aria-hidden="true">{suffix}</span>}
    </span>
  )
}
