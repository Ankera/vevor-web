'use client'

/**
 * 表单
 *
 *   const [form] = useForm()
 *   <Form form={form} initialValues={{ email: '' }} onFinish={async (values) => { ... }}>
 *     <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
 *       <Input type="email" autoComplete="email" />
 *     </Form.Item>
 *     <Button type="submit" variant="primary">Submit</Button>
 *   </Form>
 *
 * 无障碍：
 *   - 关闭浏览器原生校验气泡（noValidate），用统一的错误提示，读屏软件通过 aria-live 播报
 *   - 提交失败时，焦点移到页面上第一个出错的字段
 *   - 提交中 type="submit" 的 Button 自动显示加载状态（aria-busy）
 */
import { useId, useMemo, useState, type FormEvent, type FormHTMLAttributes, type ReactNode } from 'react'
import { FormContext } from './context'
import { FormItem } from './FormItem'
import { FormStore, type FieldError, type FormInstance, type Values } from './store'

export type FormProps = Omit<FormHTMLAttributes<HTMLFormElement>, 'onSubmit'> & {
  form?: FormInstance
  initialValues?: Values
  onFinish?: (values: Values) => void | Promise<void>
  onFinishFailed?: (errors: FieldError[]) => void
  disabled?: boolean
  children: ReactNode
}

/** 创建表单实例，用于在组件外操作表单（设置值、手动报错、重置） */
export function useForm(): [FormInstance] {
  const [store] = useState(() => new FormStore())
  return [store]
}

const FOCUSABLE = 'input:not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled])'

/** 把焦点移到 DOM 顺序上第一个出错的字段 */
function focusFirstError(errors: FieldError[]) {
  const els = errors
    .map((e) => document.getElementById(e.id))
    .filter((el): el is HTMLElement => Boolean(el))
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
  const el = els[0]
  if (!el) return
  const target = el.matches(FOCUSABLE) ? el : el.querySelector<HTMLElement>(FOCUSABLE)
  target?.focus()
}

function FormRoot({ form, initialValues, onFinish, onFinishFailed, disabled = false, children, className, ...rest }: FormProps) {
  const id = useId()
  const [store] = useState(() => {
    const s = (form as FormStore | undefined) ?? new FormStore()
    s.initialize(initialValues)
    return s
  })
  const [submitting, setSubmitting] = useState(false)
  const ctx = useMemo(() => ({ store, id, disabled, submitting }), [store, id, disabled, submitting])

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (submitting) return
    setSubmitting(true)
    try {
      const { values, errors } = await store.validateFields()
      if (errors.length) {
        focusFirstError(errors)
        onFinishFailed?.(errors)
        return
      }
      await onFinish?.(values)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <FormContext.Provider value={ctx}>
      <form noValidate onSubmit={onSubmit} className={['vv-form', className].filter(Boolean).join(' ')} {...rest}>
        {children}
      </form>
    </FormContext.Provider>
  )
}

export const Form = Object.assign(FormRoot, { Item: FormItem })
