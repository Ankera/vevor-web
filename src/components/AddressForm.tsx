'use client'

import { userApi } from '@/apis/user'
import { Button, Form, Input, useForm } from '@/components/form'
import { useAddresses } from '@/hooks/useAccount'
import { HttpError } from '@/lib/request/client'

const required = [{ required: true }]

/**
 * 两端共用：新增地址（AJAX POST 示例）
 * 提交 → POST /api/bff/user/addresses → 成功后 mutate() 刷新地址列表
 */
export function AddressForm() {
  const { mutate } = useAddresses()
  const [form] = useForm()

  return (
    <Form
      form={form}
      className="address-form"
      onFinish={async (v) => {
        try {
          const created = await userApi.addAddress({
            name: String(v.name),
            phone: String(v.phone),
            line1: String(v.line1),
            city: String(v.city),
            zip: String(v.zip),
            isDefault: false,
          })
          // 乐观更新：把新地址直接加进缓存（mock 数据不会真的保存）
          await mutate((list = []) => [...list, created], { revalidate: false })
          form.resetFields()
        } catch (err) {
          form.setFieldError('line1', err instanceof HttpError ? err.message : 'Save failed')
        }
      }}
    >
      <Form.Item name="name" label="Name" rules={required}>
        <Input autoComplete="name" />
      </Form.Item>
      <Form.Item name="phone" label="Phone" rules={required}>
        <Input type="tel" autoComplete="tel" />
      </Form.Item>
      <Form.Item name="line1" label="Address" rules={required}>
        <Input autoComplete="address-line1" />
      </Form.Item>
      <Form.Item name="city" label="City" rules={required}>
        <Input autoComplete="address-level2" />
      </Form.Item>
      <Form.Item name="zip" label="ZIP" rules={[{ required: true }, { pattern: /^[\w -]{3,10}$/, message: 'Invalid ZIP code' }]}>
        <Input autoComplete="postal-code" />
      </Form.Item>
      <Button type="submit" variant="primary">
        Add address
      </Button>
    </Form>
  )
}
