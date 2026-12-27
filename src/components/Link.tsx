import type { AnchorHTMLAttributes } from 'react'

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }

/**
 * 站内链接：输出普通 <a>，点击后浏览器整页加载（多页站，和 Laravel Blade 一样）。
 *
 * 为什么不用 next/link：next/link 是单页应用（SPA）跳转，只在浏览器里替换页面内容，
 * 不会重新加载 <head> 里的脚本，GTM / vcr.js 等"每个页面加载一次"的脚本不会再执行，页面浏览统计丢失。
 * 详见 docs/mpa.md。项目里禁止直接 import next/link（ESLint 会报错）。
 *
 * 用法和 next/link 一样：<Link href={href.goods(g)} className="card">…</Link>
 * 以后如果要改回 SPA，只需要改这一个文件。
 */
export function Link({ href, children, ...rest }: Props) {
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  )
}
