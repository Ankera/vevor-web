'use client'

import { authApi } from '@/apis/auth'
import { Button, Form, Input, useForm } from '@/components/form'
import { href } from '@/config/routes'
import { navigate } from '@/lib/navigate'
import { HttpError } from '@/lib/request/core'
import { safeRedirect } from '@/utils'

/** 两端共用的登录表单：校验、错误提示、无障碍都由 components/form 提供 */
export function LoginForm() {
  const [form] = useForm()

  return (
    <Form
      form={form}
      initialValues={{ email: 'demo@vevor.com' }}
      onFinish={async (values) => {
        try {
          await authApi.login(String(values.email), String(values.password))
          // 登录成功：回到来源页（只允许站内地址）；replace：返回键不会回到登录页
          navigate(safeRedirect(new URLSearchParams(location.search).get('redirect'), href.account()), { replace: true })
        } catch (err) {
          // 接口错误显示在密码下方（读屏会播报）
          form.setFieldError('password', err instanceof HttpError ? err.message : 'Sign in failed')
        }
      }}
    >
      <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]}>
        <Input type="email" autoComplete="email" />
      </Form.Item>
      <Form.Item name="password" label="Password" rules={[{ required: true }, { min: 6 }]} help="Mock: any 6+ characters">
        <Input type="password" autoComplete="current-password" />
      </Form.Item>
      <Button type="submit" variant="primary" block>
        Sign in
      </Button>
    </Form>
  )
}
