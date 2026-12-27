import Footer from '@/m/components/Footer'
import Header from '@/m/components/Header'

/** M 主站布局：首页、列表、商品详情、登录、个人中心… */
export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main className="m-main">{children}</main>
      <Footer />
    </>
  )
}
