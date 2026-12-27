/**
 * 表单数据仓库（纯 TS，无 React 依赖，可单测）。
 * 每个 Form.Item 只订阅自己的字段，改一个输入框不会让整个表单重新渲染。
 */
import { validateRules, type Rule } from './rules'

export type Values = Record<string, unknown>
export type FieldError = { name: string; message: string; id: string }
type FieldMeta = { rules: Rule[]; label: string; id: string }

export class FormStore {
  private values: Values = {}
  private initial: Values = {}
  private initialized = false
  private errors: Record<string, string | undefined> = {}
  private fields = new Map<string, FieldMeta>()
  private listeners = new Set<() => void>()
  private versions = new Map<string, number>()

  /** 只在第一次生效（Form 挂载时传入 initialValues） */
  initialize(values: Values = {}) {
    if (this.initialized) return
    this.initialized = true
    this.initial = { ...values }
    this.values = { ...values }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit() {
    for (const l of this.listeners) l()
  }

  getFieldValue = (name: string): unknown => this.values[name]
  getFieldsValue = (): Values => ({ ...this.values })
  getFieldError = (name: string): string | undefined => this.errors[name]

  setFieldValue(name: string, value: unknown) {
    if (Object.is(this.values[name], value)) return
    this.values = { ...this.values, [name]: value }
    this.emit()
  }

  setFieldsValue(values: Values) {
    this.values = { ...this.values, ...values }
    this.emit()
  }

  /** 手动设置错误，例如接口返回"邮箱已注册"：form.setFieldError('email', 'Email already registered') */
  setFieldError(name: string, message: string | undefined) {
    if (this.errors[name] === message) return
    this.errors = { ...this.errors, [name]: message }
    this.emit()
  }

  /** Form.Item 挂载时登记规则；返回注销函数 */
  registerField(name: string, meta: FieldMeta) {
    this.fields.set(name, meta)
    return () => {
      if (this.fields.get(name) === meta) this.fields.delete(name)
    }
  }

  getFieldId = (name: string) => this.fields.get(name)?.id

  async validateField(name: string): Promise<string | undefined> {
    const meta = this.fields.get(name)
    if (!meta) return undefined
    const version = (this.versions.get(name) ?? 0) + 1
    this.versions.set(name, version)
    const message = await validateRules(meta.rules, this.values[name], this.values, meta.label)
    // 异步校验期间又输入了：丢弃过期的结果
    if (this.versions.get(name) !== version) return this.errors[name]
    this.setFieldError(name, message)
    return message
  }

  /** 校验全部已登记字段 */
  async validateFields(): Promise<{ values: Values; errors: FieldError[] }> {
    const names = [...this.fields.keys()]
    const results = await Promise.all(names.map((n) => this.validateField(n)))
    const errors: FieldError[] = []
    results.forEach((message, i) => {
      const name = names[i]
      if (message) errors.push({ name, message, id: this.fields.get(name)?.id ?? name })
    })
    return { values: this.getFieldsValue(), errors }
  }

  resetFields() {
    this.values = { ...this.initial }
    this.errors = {}
    this.versions.clear()
    this.emit()
  }
}

/** 对外暴露的表单实例（useForm 返回） */
export type FormInstance = Pick<
  FormStore,
  | 'getFieldValue'
  | 'getFieldsValue'
  | 'getFieldError'
  | 'setFieldValue'
  | 'setFieldsValue'
  | 'setFieldError'
  | 'validateField'
  | 'validateFields'
  | 'resetFields'
>
