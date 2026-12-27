/**
 * M 根布局：<html class="m">、M 样式、每页加载一次的第三方脚本。
 * 字体：Inter Tight（src/styles/fonts.ts），通过 <html> 上的 CSS 变量提供。
 * 和 app/pc/layout.tsx 互相独立：两端可以有不同的 <head>、脚本、字体。
 * 页头页脚在布局组里：(main)/layout.tsx、(checkout)/layout.tsx
 */
import { ThirdPartyScripts } from '@/components/ThirdPartyScripts'
import { siteMetadata } from '@/loaders/site'
import { fontVariables } from '@/styles/fonts'
import '@/styles/globals.scss'
import '@/m/styles/m.scss'

export const metadata = siteMetadata

export default function MRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`m ${fontVariables}`}>
      <body>
        {children}
        <ThirdPartyScripts />
      </body>
    </html>
  )
}
