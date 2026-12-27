import Footer from '@/pc/components/Footer'
import Header from '@/pc/components/Header'

/** PC 主站布局：首页、列表、商品详情、登录、个人中心… */
export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main className="pc-container pc-main">{children}</main>
      <Footer />
    </>
  )
}
