'use client'

import { AddressForm } from '@/components/AddressForm'
import { LogoutButton } from '@/components/LogoutButton'
import { PlatformBadge } from '@/components/PlatformBadge'
import { Price } from '@/components/Price'
import { useAddresses, useCoupons, useOrders, useProfile } from '@/hooks/useAccount'
import { formatDate } from '@/utils'

/** M 个人中心：同样的 hooks、同样的接口，只是布局不同（单列、只显示最近 3 个订单） */
export default function Account() {
  const profile = useProfile()
  const orders = useOrders(1, 3)
  const addresses = useAddresses()
  const coupons = useCoupons()

  return (
    <section>
      <h1>Account <PlatformBadge platform="m" /></h1>

      <div className="account-head">
        {profile.data ? (
          <>
            <strong>{profile.data.name}</strong>
            <p className="meta">{profile.data.level} · {profile.data.points} points</p>
          </>
        ) : (
          <span className="meta">Loading…</span>
        )}
      </div>

      <div className="panel">
        <h2>Recent orders</h2>
        <ul>
          {orders.data?.list.map((o) => (
            <li key={o.id}>
              {o.id} · {o.status} · <Price value={o.total} /> <span className="meta">{formatDate(o.createdAt)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="panel">
        <h2>Addresses ({addresses.data?.length ?? '-'})</h2>
        <ul>
          {addresses.data?.map((a) => <li key={a.id}>{a.name}, {a.city}{a.isDefault && ' (default)'}</li>)}
        </ul>
        <AddressForm />
      </div>

      <div className="panel">
        <h2>Coupons ({coupons.data?.length ?? '-'})</h2>
        <ul>
          {coupons.data?.map((c) => <li key={c.id}>{c.discount} · {c.title}</li>)}
        </ul>
      </div>

      <p><LogoutButton /></p>
    </section>
  )
}
