import type { HTMLAttributes } from 'react'
import '@/m/icons/iconfont.css'
import { ICON_BASE, type IconName } from '@/m/icons/names'

type Props = { name: IconName } & HTMLAttributes<HTMLElement>

/**
 * M 端图标（iconfont：VEVOR-M）
 *   <Icon name="icon-worry_free" />
 * name 有类型提示，图标库里没有的名字会直接报错。
 * 大小、颜色用 className 控制（font-size / color），M 端不要用行内 style 写 px。
 */
export default function Icon({ name, className, ...rest }: Props) {
  return <i aria-hidden className={[ICON_BASE, name, className].filter(Boolean).join(' ')} {...rest} />
}
