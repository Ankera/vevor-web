import { Link } from '@/components/Link'
import { href } from '@/config/routes'

/** PC 主站页脚（链接参照线上；订阅邮件、App 下载、支付方式、社交待补） */
export default function Footer() {
  return (
    <footer className="pc-footer">
      <div className="pc-container footer-cols">
        <div>
          <h2>Customer Service</h2>
          <Link href={href.staticPage('contact-us')}>Contact Us</Link>
          <Link href={href.staticPage('return-policy')}>Return &amp; Refund Policy</Link>
          <Link href={href.userOrders()}>Your Orders</Link>
          <Link href={href.userIndex()}>Your Account</Link>
          <Link href={href.staticPage('shipping-policy')}>Shipping Rates &amp; Policy</Link>
          <Link href={href.staticPage('faq')}>Help &amp; FAQs</Link>
        </div>
        <div>
          <h2>Resources</h2>
          <Link href={href.staticPage('cotton')}>Protection Plans</Link>
          <Link href={href.diyIdeas()}>DIY Projects &amp; Ideas</Link>
          <Link href={href.promotion({ slug: 'pickup-guide', id: '10116' })}>Pickup Service</Link>
        </div>
        <div>
          <h2>Get to Know Us</h2>
          <Link href={href.staticPage('about-us')}>About VEVOR</Link>
          <Link href={href.staticPage('terms-of-service')}>Terms and Conditions</Link>
          <Link href={href.staticPage('privacy-policy')}>Privacy &amp; Security</Link>
        </div>
      </div>
      <div className="pc-container meta">©2009 - 2026 VEVOR All Rights Reserved.</div>
    </footer>
  )
}
