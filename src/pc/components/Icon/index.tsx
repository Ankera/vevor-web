import type { HTMLAttributes } from 'react'
import '@/pc/icons/iconfont.css'
import { ICON_BASE, type IconName } from '@/pc/icons/names'

type Props = { name: IconName } & HTMLAttributes<HTMLElement>

/**
 * PC 端图标（iconfont：VEVOR-PC）
 *   <Icon name="icon-month_warranty_36" />
 * name 有类型提示，图标库里没有的名字会直接报错。
 * 大小、颜色用 className 控制（font-size / color）。
 */
export default function Icon({ name, className, ...rest }: Props) {
  return <i aria-hidden className={[ICON_BASE, name, className].filter(Boolean).join(' ')} {...rest} />
}
