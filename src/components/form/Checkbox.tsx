'use client'

/**
 * 复选框
 *   <Checkbox checked={agree} onChange={setAgree}>I agree to the Terms</Checkbox>   // onChange 拿到 boolean
 *   <CheckboxGroup options={[{ label: 'Email', value: 'email' }, { label: 'SMS', value: 'sms' }]} />  // 值是数组
 *
 * 在 Form.Item 里：单个复选框注入 checked；多选组被包进 <fieldset> + <legend>。
 * 用原生 <input type="checkbox">，空格键切换、读屏状态由浏览器提供；indeterminate（半选）同步到原生属性。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'

type Value = string | number

export type CheckboxProps = {
  checked?: boolean
  defaultChecked?: boolean
  onChange?: (checked: boolean) => void
  onBlur?: () => void
  indeterminate?: boolean
  disabled?: boolean
  name?: string
  value?: Value
  id?: string
  children?: ReactNode
  className?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  'aria-required'?: boolean
  'aria-label'?: string
}

export function Checkbox(props: CheckboxProps) {
  const { defaultChecked = false, onChange, onBlur, indeterminate, disabled, name, value, id, children, className } = props
  const [inner, setInner] = useState(defaultChecked)
  const controlled = 'checked' in props
  const current = controlled ? Boolean(props.checked) : inner
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = Boolean(indeterminate)
  }, [indeterminate])

  return (
    <label className={['vv-checkbox', disabled && 'is-disabled', className].filter(Boolean).join(' ')}>
      <input
        ref={ref}
        id={id}
        type="checkbox"
        name={name}
        value={value === undefined ? undefined : String(value)}
        checked={current}
        disabled={disabled}
        aria-invalid={props['aria-invalid'] || undefined}
        aria-describedby={props['aria-describedby']}
        aria-required={props['aria-required'] || undefined}
        aria-label={props['aria-label']}
        aria-checked={indeterminate ? 'mixed' : undefined}
        onChange={(e) => {
          if (!controlled) setInner(e.target.checked)
          onChange?.(e.target.checked)
        }}
        onBlur={onBlur}
      />
      {children && <span>{children}</span>}
    </label>
  )
}
Checkbox.vvField = 'checked' as const

export type CheckboxGroupProps = {
  value?: Value[]
  defaultValue?: Value[]
  onChange?: (value: Value[]) => void
  onBlur?: () => void
  options: Array<{ label: ReactNode; value: Value; disabled?: boolean }>
  name?: string
  disabled?: boolean
  direction?: 'horizontal' | 'vertical'
  className?: string
  'aria-invalid'?: boolean
  'aria-label'?: string
}

export function CheckboxGroup(props: CheckboxGroupProps) {
  const { defaultValue = [], onChange, onBlur, options, name, disabled, direction = 'horizontal', className } = props
  const [inner, setInner] = useState<Value[]>(defaultValue)
  const controlled = 'value' in props
  const current = (controlled ? props.value : inner) ?? []

  function toggle(v: Value, on: boolean) {
    // 保持 options 的顺序
    const next = options.map((o) => o.value).filter((x) => (x === v ? on : current.includes(x)))
    if (!controlled) setInner(next)
    onChange?.(next)
  }

  return (
    <div
      className={['vv-choice-group', `is-${direction}`, className].filter(Boolean).join(' ')}
      role={props['aria-label'] ? 'group' : undefined}
      aria-label={props['aria-label']}
    >
      {options.map((o) => (
        <Checkbox
          key={String(o.value)}
          name={name}
          value={o.value}
          checked={current.includes(o.value)}
          disabled={disabled || o.disabled}
          aria-invalid={props['aria-invalid']}
          onChange={(on) => toggle(o.value, on)}
          onBlur={onBlur}
        >
          {o.label}
        </Checkbox>
      ))}
    </div>
  )
}
CheckboxGroup.vvField = 'checkboxgroup' as const
