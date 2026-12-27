'use client'

import { createContext, useContext } from 'react'
import type { FormStore } from './store'

export type FormContextValue = {
  store: FormStore
  /** 表单 id 前缀，Form.Item 用它生成字段 id */
  id: string
  disabled: boolean
  submitting: boolean
}

export const FormContext = createContext<FormContextValue | null>(null)

export function useFormContext(): FormContextValue {
  const ctx = useContext(FormContext)
  if (!ctx) throw new Error('Form.Item 必须放在 <Form> 里面')
  return ctx
}
