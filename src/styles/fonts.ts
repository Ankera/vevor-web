/**
 * 站点字体（自托管）。字体文件在 ./fonts/（从老站 vevorstatic.com 拷贝，基本不会变，直接提交在仓库里）。
 * 换字体：替换 ./fonts/ 里的文件并改下面的 path。
 *
 * 用 Next 的 next/font/local 引入，生成的 CSS 就是：
 *   @font-face { font-family: 'Inter Tight'; font-style: normal; font-weight: 400; font-display: swap; src: url(/_next/static/media/xxx.woff2) format('woff2') }
 *   @font-face { … font-weight: 700 … }
 * 比手写 @font-face 多做了三件事：
 *   1. 首屏自动 <link rel="preload">，字体更早开始下载
 *   2. 生成按 Inter Tight 尺寸校准过的 Arial 兜底字体（size-adjust），字体加载完成前后文字宽度几乎不变，页面不跳（CLS）
 *   3. 文件输出到 /_next/static/media/，文件名带 hash，随静态资源一起上传 S3、缓存一年
 *
 * 在 app/pc/layout.tsx、app/m/layout.tsx 的 <html> 上挂 interTight.variable，
 * CSS 里通过 var(--font-inter-tight) 使用（见 styles/_variables.scss 的 --font-family）。
 */
import localFont from 'next/font/local'

export const interTight = localFont({
  src: [
    { path: './fonts/InterTight-400.87ecc18.woff2', weight: '400', style: 'normal' },
    { path: './fonts/InterTight-700.de93c85.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-inter-tight',
  adjustFontFallback: 'Arial',
  fallback: ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
})

/**
 * 老站的 iconfont 字体（./fonts/iconfont.42aabee.woff2）。
 * 只有字体文件还不能用：每个图标对应哪个字符（.icon-xxx:before { content: '\e6xx' }）在老站的 CSS 里。
 * 新项目的图标请优先用 pnpm icon（PC、M 各自的 iconfont 项目，带类名和类型）；
 * 这份字体用于迁移期间对照老页面，确认不再需要后删除。
 * 使用：font-family: var(--font-vevor-icon)
 */
export const legacyIconFont = localFont({
  src: './fonts/iconfont.42aabee.woff2',
  display: 'block', // 图标字体加载前不显示兜底字符（否则会闪出方框或乱码）
  variable: '--font-vevor-icon',
  preload: false, // 不是每个页面都用，不预加载
  adjustFontFallback: false,
})

/** 挂到 <html className> 上的类名 */
export const fontVariables = `${interTight.variable} ${legacyIconFont.variable}`
