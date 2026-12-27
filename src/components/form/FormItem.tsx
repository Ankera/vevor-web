'use client'

/**
 * 表单项：负责标签、校验、错误提示，把 value / onChange 等注入给子控件。
 *
 *   <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]} help="We never share it">
 *     <Input type="email" />
 *   </Form.Item>
 *
 * 校验时机：第一次在失去焦点时校验（不打扰正在输入的用户）；出错后改为边输入边校验，改对了立刻消失。
 * 无障碍：
 *   - 普通控件：<label for> 关联；单选组、多选组：<fieldset> + <legend>
 *   - aria-invalid、aria-required、aria-describedby（指向帮助文字和错误信息）
 *   - 错误信息放在 aria-live="polite" 区域，出现时读屏软件会播报
 *   - 必填星号 aria-hidden，读屏软件靠 aria-required 知道必填
 */
import { Children, cloneElement, isValidElement, useEffect, useSyncExternalStore, type ReactElement, type ReactNode } from 'react'
import { useFormContext } from './context'
import type { Rule } from './rules'

/** 子控件声明自己的类型（组件上的静态属性 vvField） */
export type FieldKind = 'value' | 'checked' | 'radiogroup' | 'checkboxgroup'

export type FormItemProps = {
  name: string
  label?: ReactNode
  rules?: Rule[]
  help?: ReactNode
  /** 不写时根据 rules 里有没有 required 自动判断 */
  required?: boolean
  /** 固定校验时机；不写则"先失焦校验，出错后边输入边校验" */
  validateTrigger?: 'blur' | 'change'
  className?: string
  children: ReactElement
}

type ChildProps = {
  onChange?: (value: unknown) => void
  onBlur?: (...args: unknown[]) => void
  disabled?: boolean
}

export function FormItem({ name, label, rules = [], help, required, validateTrigger, className, children }: FormItemProps) {
  const { store, id: formId, disabled } = useFormContext()
  const id = `${formId}-${name}`.replace(/:/g, '')
  const helpId = `${id}-help`
  const errorId = `${id}-error`
  const labelText = typeof label === 'string' ? label : name

  useEffect(() => store.registerField(name, { rules, label: labelText, id }), [store, name, rules, labelText, id])

  const value = useSyncExternalStore(store.subscribe, () => store.getFieldValue(name), () => store.getFieldValue(name))
  const error = useSyncExternalStore(store.subscribe, () => store.getFieldError(name), () => store.getFieldError(name))

  const child = Children.only(children)
  if (!isValidElement(child)) return null
  const kind: FieldKind = (child.type as { vvField?: FieldKind }).vvField ?? 'value'
  const isGroup = kind === 'radiogroup' || kind === 'checkboxgroup'
  const isRequired = required ?? rules.some((r) => r.required)
  const trigger = validateTrigger ?? (error ? 'change' : 'blur')
  const childProps = child.props as ChildProps
  const describedBy = [help ? helpId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined

  const injected: Record<string, unknown> = {
    name,
    [kind === 'checked' ? 'checked' : 'value']: value,
    onChange: (v: unknown) => {
      store.setFieldValue(name, v)
      childProps.onChange?.(v)
      if (trigger === 'change') void store.validateField(name)
    },
    onBlur: (...args: unknown[]) => {
      childProps.onBlur?.(...args)
      if (trigger === 'blur') void store.validateField(name)
    },
    disabled: disabled || childProps.disabled,
    'aria-invalid': error ? true : undefined,
  }
  if (!isGroup) {
    injected.id = id
    injected['aria-describedby'] = describedBy
    injected['aria-required'] = isRequired || undefined
  }

  const control = cloneElement(child as ReactElement<Record<string, unknown>>, injected)
  const requiredMark = isRequired ? (
    <span className="vv-form-required" aria-hidden="true">
      *
    </span>
  ) : null

  return (
    <div className={['vv-form-item', error ? 'is-invalid' : '', className].filter(Boolean).join(' ')}>
      {isGroup ? (
        <fieldset
          id={id}
          className="vv-form-fieldset"
          role={kind === 'radiogroup' ? 'radiogroup' : undefined}
          aria-describedby={describedBy}
          aria-required={kind === 'radiogroup' && isRequired ? true : undefined}
          aria-invalid={kind === 'radiogroup' && error ? true : undefined}
        >
          {label && (
            <legend className="vv-form-label">
              {label}
              {requiredMark}
            </legend>
          )}
          {control}
        </fieldset>
      ) : (
        <>
          {label && (
            <label htmlFor={id} className="vv-form-label">
              {label}
              {requiredMark}
            </label>
          )}
          {control}
        </>
      )}
      {help && (
        <p id={helpId} className="vv-form-help">
          {help}
        </p>
      )}
      {/* 始终渲染：aria-live 区域必须先存在，内容变化时才会被播报 */}
      <p id={errorId} className="vv-form-error" aria-live="polite">
        {error}
      </p>
    </div>
  )
}
