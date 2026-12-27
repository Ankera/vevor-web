'use client'

/** 组件演示（/ui）：表单、Modal、Drawer。上线前可删除该路由 */
import { useState } from 'react'
import { Drawer, type DrawerPlacement } from '@/components/Drawer'
import { Button, Checkbox, CheckboxGroup, Form, Input, RadioGroup, useForm } from '@/components/form'
import { Modal } from '@/components/Modal'
import type { Platform } from '@/lib/platform'
import { sleep } from '@/utils'

export function UiDemo({ platform }: { platform: Platform }) {
  const [form] = useForm()
  const [result, setResult] = useState('')
  const [modal, setModal] = useState(false)
  const [nested, setNested] = useState(false)
  const [drawer, setDrawer] = useState<DrawerPlacement | null>(null)
  const [lastPlacement, setLastPlacement] = useState<DrawerPlacement>(platform === 'm' ? 'bottom' : 'right')

  return (
    <section className="ui-demo">
      <h1>UI components ({platform})</h1>

      <h2>Form</h2>
      <Form
        form={form}
        initialValues={{ shipping: 'std', notify: ['email'] }}
        onFinish={async (values) => {
          await sleep(800) // 模拟提交，按钮自动 loading
          if (values.email === 'taken@vevor.com') {
            form.setFieldError('email', 'This email is already registered') // 接口返回的错误
            return
          }
          setResult(JSON.stringify(values, null, 2))
        }}
      >
        <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]} help="Try taken@vevor.com">
          <Input type="email" autoComplete="email" allowClear />
        </Form.Item>
        <Form.Item
          name="password"
          label="Password"
          rules={[{ required: true }, { min: 8 }, { pattern: /\d/, message: 'Password must contain a number' }]}
        >
          <Input type="password" autoComplete="new-password" />
        </Form.Item>
        <Form.Item name="nickname" label="Nickname" rules={[{ max: 20 }]}>
          <Input maxLength={20} showCount />
        </Form.Item>
        <Form.Item name="shipping" label="Shipping" rules={[{ required: true }]}>
          <RadioGroup
            options={[
              { label: 'Standard', value: 'std' },
              { label: 'Express', value: 'exp' },
              { label: 'Pickup (unavailable)', value: 'pick', disabled: true },
            ]}
          />
        </Form.Item>
        <Form.Item name="notify" label="Notify me by" rules={[{ required: true, message: 'Choose at least one' }]}>
          <CheckboxGroup
            options={[
              { label: 'Email', value: 'email' },
              { label: 'SMS', value: 'sms' },
            ]}
          />
        </Form.Item>
        <Form.Item name="agree" rules={[{ required: true, message: 'Please accept the terms' }]}>
          <Checkbox>I agree to the Terms of Service</Checkbox>
        </Form.Item>
        <div className="ui-demo-row">
          <Button type="submit" variant="primary">Submit</Button>
          <Button type="button" onClick={() => form.resetFields()}>Reset</Button>
        </div>
      </Form>
      {result && <pre className="ui-demo-result" aria-live="polite">{result}</pre>}

      <h2>Buttons</h2>
      <div className="ui-demo-row">
        <Button variant="primary">Primary</Button>
        <Button>Default</Button>
        <Button variant="danger">Danger</Button>
        <Button variant="text">Text</Button>
        <Button variant="link">Link</Button>
        <Button loading>Loading</Button>
        <Button disabled>Disabled</Button>
        <Button size="small">Small</Button>
        <Button size="large">Large</Button>
      </div>

      <h2>Modal</h2>
      <Button variant="primary" onClick={() => setModal(true)}>Open modal</Button>
      <Modal
        open={modal}
        title="Remove item"
        onClose={() => setModal(false)}
        onOk={async () => {
          await sleep(800)
          setModal(false)
        }}
        okText="Remove"
      >
        <p>Remove “VEVOR Diesel Air Heater” from your cart?</p>
        <Button variant="link" onClick={() => setNested(true)}>Open a nested modal</Button>
      </Modal>
      <Modal open={nested} title="Nested modal" onClose={() => setNested(false)} centered>
        Press Esc: only this one closes.
      </Modal>

      <h2>Drawer</h2>
      <div className="ui-demo-row">
        {(['left', 'right', 'top', 'bottom'] as const).map((p) => (
          <Button
            key={p}
            onClick={() => {
              setLastPlacement(p)
              setDrawer(p)
            }}
          >
            {p}
          </Button>
        ))}
      </div>
      <Drawer
        open={drawer !== null}
        placement={lastPlacement}
        title="Filters"
        onClose={() => setDrawer(null)}
        footer={
          <Button variant="primary" block onClick={() => setDrawer(null)}>
            Apply
          </Button>
        }
      >
        <Form onFinish={() => setDrawer(null)}>
          <Form.Item name="keyword" label="Keyword">
            <Input allowClear data-autofocus />
          </Form.Item>
          <Form.Item name="price" label="Price">
            <RadioGroup
              direction="vertical"
              options={[
                { label: 'Under $100', value: 'lt100' },
                { label: '$100 – $500', value: '100-500' },
                { label: 'Over $500', value: 'gt500' },
              ]}
            />
          </Form.Item>
        </Form>
      </Drawer>
    </section>
  )
}
