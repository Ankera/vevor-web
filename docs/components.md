# 公共组件：表单、Modal、Drawer

演示页：本地打开 `/ui`（PC 3001、M 3002），表单、按钮、Modal、Drawer 都在上面。上线前删除路由表里的 `ui`。

```
src/components/
├── form/                 表单（PC、M 共用）
│   ├── index.ts          统一导出：import { Form, Button, Input, … } from '@/components/form'
│   ├── Form.tsx          Form、useForm
│   ├── FormItem.tsx      Form.Item：标签、校验、错误提示
│   ├── Button.tsx  Input.tsx  Radio.tsx  Checkbox.tsx
│   ├── rules.ts          校验规则（纯函数，有单测）
│   ├── store.ts          表单数据仓库（纯 TS，有单测）
│   └── _form.scss
├── Modal/                对话框（index.tsx、_modal.scss）
├── Drawer/               抽屉（index.tsx、_drawer.scss）
└── overlay/              Modal、Drawer 共用：动画、焦点、Esc、滚动锁定、背景 inert
```

样式在 `pc.scss`、`m.scss` 里各 `@use` 一次。组件样式只写一份，**尺寸由各端的 CSS 变量决定**：

| 变量 | PC | M | 说明 |
| --- | --- | --- | --- |
| `--vv-control-h` | 36px | 44px | 按钮、输入框高度。M 端 ≥ 44px，满足触控目标要求 |
| `--vv-control-h-sm` / `-lg` | 28 / 44px | 32 / 48px | small / large |
| `--vv-font` | 14px | 15px | 字号 |
| `--vv-radius` | 6px | 8px | 圆角 |
| `--vv-modal-width` | 520px | 90vw | Modal 默认宽度 |
| `--vv-drawer-size` | 378px | 85vw | Drawer 左右方向默认宽度 |

M 端的 px（包括这些变量）会自动转成 rem；边框写大写 `1PX` 保持细线。

---

## 1. 表单

### 1.1 用法

```tsx
import { Button, Checkbox, CheckboxGroup, Form, Input, RadioGroup, useForm } from '@/components/form'

const [form] = useForm()

<Form
  form={form}
  initialValues={{ shipping: 'std' }}
  onFinish={async (values) => {
    try {
      await api.register(values)            // 提交中 type="submit" 的按钮自动 loading
    } catch (e) {
      form.setFieldError('email', 'This email is already registered')   // 接口错误显示在字段下方
    }
  }}
>
  <Form.Item name="email" label="Email" rules={[{ required: true }, { type: 'email' }]} help="We never share it">
    <Input type="email" autoComplete="email" allowClear />
  </Form.Item>
  <Form.Item name="password" label="Password" rules={[{ required: true }, { min: 8 }]}>
    <Input type="password" autoComplete="new-password" />
  </Form.Item>
  <Form.Item name="shipping" label="Shipping">
    <RadioGroup options={[{ label: 'Standard', value: 'std' }, { label: 'Express', value: 'exp' }]} />
  </Form.Item>
  <Form.Item name="notify" label="Notify me by" rules={[{ required: true }]}>
    <CheckboxGroup options={[{ label: 'Email', value: 'email' }, { label: 'SMS', value: 'sms' }]} />
  </Form.Item>
  <Form.Item name="agree" rules={[{ required: true, message: 'Please accept the terms' }]}>
    <Checkbox>I agree to the Terms</Checkbox>
  </Form.Item>
  <Button type="submit" variant="primary" block>Create account</Button>
</Form>
```

已经在用的地方：`components/LoginForm.tsx`、`components/AddressForm.tsx`。

### 1.2 API

**Form**

| 属性 | 说明 |
| --- | --- |
| `form` | `useForm()` 创建的实例，需要在外部操作表单时传 |
| `initialValues` | 初始值（只在第一次生效；`resetFields()` 会回到这里） |
| `onFinish(values)` | 校验通过后调用，可以返回 Promise（期间提交按钮 loading） |
| `onFinishFailed(errors)` | 校验失败 |
| `disabled` | 禁用所有字段和提交按钮 |

**表单实例（useForm）**：`getFieldValue`、`getFieldsValue`、`setFieldValue`、`setFieldsValue`、`getFieldError`、`setFieldError`、`validateField`、`validateFields`、`resetFields`。

**Form.Item**

| 属性 | 说明 |
| --- | --- |
| `name` | 字段名（必填） |
| `label` | 标签；单选组、多选组会渲染成 `<legend>` |
| `rules` | 校验规则，见 1.3 |
| `help` | 帮助文字（通过 aria-describedby 关联给读屏） |
| `required` | 显示必填星号；不写时根据 rules 判断 |
| `validateTrigger` | `'blur'` / `'change'`；默认：先失焦校验，出错后边输入边校验 |

**控件**（都可以脱离 Form 单独使用，`onChange` 直接拿到值，不是事件）

| 组件 | 主要属性 |
| --- | --- |
| `Button` | `variant`：primary / default / text / link / danger；`size`；`block`；`loading`；`icon`；`type` 默认 `button` |
| `Input` | `value` / `onChange(string)`；`type="password"` 自带显示/隐藏；`allowClear`；`prefix` / `suffix`；`maxLength` + `showCount`；`size` |
| `RadioGroup` / `Radio` | `options` 或子元素 `<Radio value>`；`direction`；单独使用时传 `aria-label` |
| `Checkbox` | `checked` / `onChange(boolean)`；`indeterminate` |
| `CheckboxGroup` | `options`；值是数组 |

### 1.3 校验规则

| 规则 | 示例 | 说明 |
| --- | --- | --- |
| `required` | `{ required: true }` | 空字符串、空数组、`false`（复选框未勾选）都算空 |
| `type` | `{ type: 'email' }` | `email` / `url` / `number` |
| `min` / `max` / `len` | `{ min: 8 }` | 字符串按长度、数字按大小、数组按个数 |
| `pattern` | `{ pattern: /\d/, message: '…' }` | 正则 |
| `whitespace` | `{ required: true, whitespace: true }` | 只有空格也算空 |
| `validator` | `{ validator: async (v, values) => (taken ? 'Taken' : undefined) }` | 返回字符串即错误；可以异步，过期结果会被丢弃 |
| `message` | 任意规则上 | 自定义提示；默认英文提示在 `rules.ts` 的 `MESSAGES`，接入多语言时替换 |

非必填字段为空时，其他规则跳过（选填的邮箱没填不会报格式错误）。

### 1.4 无障碍

| 场景 | 做法 |
| --- | --- |
| 标签 | 输入框 `<label for>`；单选组、多选组 `<fieldset>` + `<legend>`，单选组 `role="radiogroup"` |
| 必填 | `aria-required`；星号 `aria-hidden`（不让读屏念"星号"） |
| 错误 | `aria-invalid`；错误文字通过 `aria-describedby` 关联；放在 `aria-live="polite"` 区域，出现时播报；预留高度，页面不跳动 |
| 提交失败 | 焦点自动移到页面上第一个出错的字段 |
| 浏览器校验 | 关闭原生气泡（`noValidate`），统一由组件提示 |
| 单选、复选 | 用原生 `<input>`（`accent-color` 着色），方向键、空格、读屏状态由浏览器提供 |
| 按钮 | 默认 `type="button"` 防误提交；loading 用 `aria-busy` + `aria-disabled`（保留焦点）；只有图标时必须传 `aria-label` |
| 输入框附加按钮 | 清除、显示密码是真正的 `<button>`，有 `aria-label`；显示密码用 `aria-pressed` |
| 焦点可见 | `:focus-visible` 焦点框（键盘可见，鼠标点击不显示） |
| 自动填充 | 示例里都写了 `autoComplete`，方便密码管理器和浏览器填充 |

---

## 2. Modal

```tsx
import { Modal } from '@/components/Modal'

<Modal open={open} title="Remove item" onClose={() => setOpen(false)} onOk={remove} okText="Remove">
  Remove this item from your cart?
</Modal>
```

| 属性 | 默认 | 说明 |
| --- | --- | --- |
| `open` / `onClose` | — | 打开状态 / 关闭回调（Esc、遮罩、关闭按钮、取消都会调用） |
| `title` | — | 标题（`<h2>`，对话框的无障碍名称）；不写时必须传 `aria-label` |
| `onOk` / `okText` / `cancelText` | — / OK / Cancel | 传了 `onOk` 才显示默认底部按钮；`onOk` 返回 Promise 时确定按钮自动 loading |
| `footer` | — | 自定义底部；`null` 不显示 |
| `width` | `--vv-modal-width` | 数字为 px |
| `centered` | false | 垂直居中 |
| `closable` / `maskClosable` / `keyboard` | true | 关闭按钮 / 点遮罩关闭 / Esc 关闭 |
| `keepMounted` | false | 关闭后保留 DOM（里面的表单内容不丢） |
| `initialFocusRef` | — | 打开后焦点给谁；也可以在内部元素上加 `data-autofocus` |
| `afterOpen` / `afterClose` | — | 动画结束后回调 |

**动画**（参考 antd）：遮罩 0.2s 淡入；对话框**从点击位置**放大进场（`scale(0.2) → 1`，0.3s `cubic-bezier(0.08, 0.82, 0.17, 1)`），键盘打开时从中心放大；关闭 0.2s `cubic-bezier(0.78, 0.14, 0.15, 0.86)` 缩小淡出。

---

## 3. Drawer

```tsx
import { Drawer } from '@/components/Drawer'

<Drawer open={open} placement="right" title="Filters" onClose={() => setOpen(false)}
  footer={<Button variant="primary" block onClick={apply}>Apply</Button>}>
  …
</Drawer>
```

| 属性 | 默认 | 说明 |
| --- | --- | --- |
| `placement` | `right` | `left` / `right` / `top` / `bottom` |
| `size` | 左右：`--vv-drawer-size`；上下：内容高度（最高 80vh） | 左右是宽度、上下是高度；数字为 px |
| `title` / `extra` / `footer` | — | 标题、标题栏右侧操作、底部 |
| 其余 | — | 与 Modal 相同：`open`、`onClose`、`closable`、`maskClosable`、`keyboard`、`keepMounted`、`initialFocusRef`、`afterOpen`、`afterClose` |

**动画**（参考 antd）：遮罩淡入；面板从对应方向滑入/滑出（`translate`，0.3s `cubic-bezier(0.23, 1, 0.32, 1)`）。底部弹出时顶部圆角，并留出 iPhone 底部安全区。

M 端常用：`placement="bottom"` 做底部弹层（选规格、筛选），`placement="left"` 做侧边菜单。

---

## 4. Modal / Drawer 的无障碍

| 要求 | 做法 |
| --- | --- |
| 语义 | `role="dialog"`、`aria-modal="true"`、`aria-labelledby` 指向标题（Modal 还有 `aria-describedby` 指向内容） |
| 打开时 | 焦点移入弹层（默认给弹层本身，读屏会读出标题；可用 `initialFocusRef` / `data-autofocus` 指定） |
| 焦点锁定 | Tab / Shift+Tab 只在弹层内循环 |
| 背景 | `<body>` 下其他元素设为 `inert`：读屏和键盘都无法访问背景内容 |
| 关闭 | Esc 关闭（多层叠加时只关最上面一层）；关闭后焦点回到打开它的按钮 |
| 遮罩 | `aria-hidden`；只有在遮罩上按下并松开才关闭（在弹层里拖选文字、松手到外面不会误关） |
| 关闭按钮 | 真正的 `<button>`，`aria-label="Close"` |
| 滚动 | 打开时锁定页面滚动（补上滚动条宽度，页面不左右跳）；弹层内 `overscroll-behavior: contain` |
| 减少动态效果 | 系统开启"减少动态效果"时不播放动画（CSS + JS 同时处理） |
| SSR | 弹层只在浏览器里渲染到 `<body>` 下的独立容器（Portal），不影响服务端 HTML |

---

## 5. 实现说明（维护者看）

| 文件 | 作用 |
| --- | --- |
| `overlay/useOverlay.ts` | 挂载/卸载与动画状态机（先以 `data-state="closed"` 渲染一帧，下一帧切 `open`；关闭后等动画时长再卸载）、Portal 容器、焦点管理、Esc、滚动锁定 |
| `overlay/stack.ts` | 弹层栈：只有最上层响应 Esc；设置/还原背景 `inert`（只还原自己设置过的） |
| `overlay/scrollLock.ts` | 引用计数的滚动锁定 |
| `overlay/pointer.ts` | 记录最近一次点击位置，Modal 用来设置放大原点 |
| `form/store.ts` | 每个 Form.Item 只订阅自己的字段（`useSyncExternalStore`），改一个输入框不会让整个表单重渲染 |

测试：`tests/form.test.mjs`（校验规则、表单仓库、异步校验竞态）。组件交互（焦点、动画）建议后续用 Playwright 在 `/ui` 页面上做 E2E。
