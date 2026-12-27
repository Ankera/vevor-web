/**
 * 通用工具函数入口：纯函数、无副作用，服务端 / 浏览器 / PC / M 都能用。
 *   import { formatPrice, debounce } from '@/utils'
 *
 * 分类：
 *   format    金额、折扣、数字、日期格式化
 *   string    截断、slug、安全解码
 *   url       查询参数、站内跳转校验
 *   validate  表单校验
 *   function  防抖、节流、sleep
 *   html      富文本清洗（sanitizeHtml）
 *
 * 与框架/业务相关的不放这里：路由 → lib/router，端识别 → lib/platform，请求 → lib/request
 */
export * from './format'
export * from './string'
export * from './url'
export * from './validate'
export * from './function'
export * from './html'
