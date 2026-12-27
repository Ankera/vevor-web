'use client'

/**
 * 单选
 *   <RadioGroup options={[{ label: 'Standard', value: 'std' }, { label: 'Express', value: 'exp' }]} />
 *   <RadioGroup><Radio value="std">Standard</Radio><Radio value="exp">Express</Radio></RadioGroup>
 *
 * 用原生 <input type="radio">：方向键切换、Tab 进出整组、读屏"第 1 项，共 2 项"全部由浏览器提供。
 * 在 Form.Item 里会被包进 <fieldset role="radiogroup"> + <legend>（组标签）。
 * 单独使用（不在 Form.Item 里）时请传 aria-label 或 aria-labelledby 作为组名。
 */
import { createContext, useContext, useId, useState, type ReactNode } from 'react'

type Value = string | number

type GroupCtx = {
  name: string
  value: Value | undefined
  disabled?: boolean
  onChange: (v: Value) => void
  onBlur?: () => void
}
const RadioGroupContext = createContext<GroupCtx | null>(null)

export type RadioProps = { value: Value; disabled?: boolean; children: ReactNode; className?: string }

export function Radio({ value, disabled, children, className }: RadioProps) {
  const g = useContext(RadioGroupContext)
  if (!g) throw new Error('<Radio> 必须放在 <RadioGroup> 里')
  const isDisabled = g.disabled || disabled
  return (
    <label className={['vv-radio', isDisabled && 'is-disabled', className].filter(Boolean).join(' ')}>
      <input
        type="radio"
        name={g.name}
        value={String(value)}
        checked={g.value === value}
        disabled={isDisabled}
        onChange={() => g.onChange(value)}
        onBlur={g.onBlur}
      />
      <span>{children}</span>
    </label>
  )
}

export type RadioGroupProps = {
  value?: Value
  defaultValue?: Value
  onChange?: (value: Value) => void
  onBlur?: () => void
  options?: Array<{ label: ReactNode; value: Value; disabled?: boolean }>
  name?: string
  disabled?: boolean
  direction?: 'horizontal' | 'vertical'
  children?: ReactNode
  className?: string
  'aria-invalid'?: boolean
  'aria-label'?: string
  'aria-labelledby'?: string
}

export function RadioGroup(props: RadioGroupProps) {
  const { defaultValue, onChange, onBlur, options, name, disabled, direction = 'horizontal', children, className } = props
  const autoName = useId()
  const [inner, setInner] = useState(defaultValue)
  const controlled = 'value' in props
  const current = controlled ? props.value : inner
  const labelled = props['aria-label'] || props['aria-labelledby']

  const ctx: GroupCtx = {
    name: name ?? autoName,
    value: current,
    disabled,
    onBlur,
    onChange: (v) => {
      if (!controlled) setInner(v)
      onChange?.(v)
    },
  }

  return (
    <RadioGroupContext.Provider value={ctx}>
      <div
        className={['vv-choice-group', `is-${direction}`, className].filter(Boolean).join(' ')}
        // 单独使用时自己当 radiogroup；在 Form.Item 里外层 fieldset 已经是 radiogroup
        role={labelled ? 'radiogroup' : undefined}
        aria-label={props['aria-label']}
        aria-labelledby={props['aria-labelledby']}
        aria-invalid={labelled && props['aria-invalid'] ? true : undefined}
      >
        {options
          ? options.map((o) => (
              <Radio key={String(o.value)} value={o.value} disabled={o.disabled}>
                {o.label}
              </Radio>
            ))
          : children}
      </div>
    </RadioGroupContext.Provider>
  )
}
RadioGroup.vvField = 'radiogroup' as const
