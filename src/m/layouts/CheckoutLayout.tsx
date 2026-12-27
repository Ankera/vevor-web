import CheckoutFooter from '@/m/components/CheckoutFooter'
import CheckoutHeader from '@/m/components/CheckoutHeader'

/** M 交易布局：购物车、结算 */
export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <CheckoutHeader />
      <main className="m-main m-checkout-main">{children}</main>
      <CheckoutFooter />
    </>
  )
}
