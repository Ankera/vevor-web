/**
 * 表单组件（PC、M 共用；尺寸由各端的 CSS 变量决定，见 docs/components.md）
 *   import { Form, useForm, Button, Input, RadioGroup, Radio, Checkbox, CheckboxGroup } from '@/components/form'
 */
export { Form, useForm, type FormProps } from './Form'
export { FormItem, type FormItemProps } from './FormItem'
export { Button, type ButtonProps } from './Button'
export { Input, type InputProps } from './Input'
export { Radio, RadioGroup, type RadioProps, type RadioGroupProps } from './Radio'
export { Checkbox, CheckboxGroup, type CheckboxProps, type CheckboxGroupProps } from './Checkbox'
export { validateRules, isEmptyValue, MESSAGES, type Rule } from './rules'
export type { FormInstance, FieldError, Values } from './store'
