/**
 * 站点 / 语言 / 币种（线上："VEVOR US EN / USD"，点开选择国家站点、语言、币种）。
 * 各国站点是独立域名（vevor.com、vevor.co.uk…），切换 = 跳到对应域名，多站点方案见 docs/todo.md。
 * 目前只显示当前站点，选择面板待多站点接入后实现（可用 Modal / Drawer）。
 */
export function SiteSelector({ site = 'US', lang = 'EN', currency = 'USD' }: { site?: string; lang?: string; currency?: string }) {
  return (
    <span className="site-selector" title="Country / Language / Currency">
      VEVOR {site} {lang} / {currency}
    </span>
  )
}
