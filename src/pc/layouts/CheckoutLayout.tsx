import CheckoutFooter from '@/pc/components/CheckoutFooter'
import CheckoutHeader from '@/pc/components/CheckoutHeader'

/** PC 交易布局：购物车、结算 */
export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <CheckoutHeader />
      <main className="pc-container pc-main">{children}</main>
      <CheckoutFooter />
    </>
  )
}
