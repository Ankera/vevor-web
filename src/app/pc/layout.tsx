/**
 * PC 根布局：<html class="pc">、PC 样式、每页加载一次的第三方脚本。
 * 字体：Inter Tight（src/styles/fonts.ts），通过 <html> 上的 CSS 变量提供。
 * 和 app/m/layout.tsx 互相独立：两端可以有不同的 <head>、脚本、字体。
 * 页头页脚在布局组里：(main)/layout.tsx、(checkout)/layout.tsx
 */
import { ThirdPartyScripts } from '@/components/ThirdPartyScripts'
import { siteMetadata } from '@/loaders/site'
import { fontVariables } from '@/styles/fonts'
import '@/styles/globals.scss'
import '@/pc/styles/pc.scss'

export const metadata = siteMetadata

export default function PcRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`pc ${fontVariables}`}>
      <body>
        {children}
        <ThirdPartyScripts />
      </body>
    </html>
  )
}
