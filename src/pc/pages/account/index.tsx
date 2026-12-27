'use client'

import { useState } from 'react'
import { AddressForm } from '@/components/AddressForm'
import { LogoutButton } from '@/components/LogoutButton'
import { PlatformBadge } from '@/components/PlatformBadge'
import { Price } from '@/components/Price'
import { useAddresses, useCoupons, useOrders, useProfile } from '@/hooks/useAccount'
import { formatDate } from '@/utils'

/** PC 个人中心：左侧资料，右侧订单（带翻页）、地址、优惠券。数据全部来自共用 hooks */
export default function Account() {
  const [page, setPage] = useState(1)
  const profile = useProfile()
  const orders = useOrders(page)
  const addresses = useAddresses()
  const coupons = useCoupons()

  const totalPages = orders.data ? Math.ceil(orders.data.total / orders.data.pageSize) : 1

  return (
    <section>
      <h1>My Account <PlatformBadge platform="pc" /></h1>
      <div className="account">
        <aside className="account-side">
          {profile.data ? (
            <>
              <p><strong>{profile.data.name}</strong></p>
              <p className="meta">{profile.data.email}</p>
              <p className="meta">{profile.data.level} · {profile.data.points} points</p>
              <LogoutButton />
            </>
          ) : (
            <p className="meta">Loading…</p>
          )}
        </aside>

        <div className="account-main">
          <div className="panel">
            <h2>Orders {orders.data && <span className="meta">({orders.data.total})</span>}</h2>
            {orders.data ? (
              <>
                <table cellPadding={6}>
                  <tbody>
                    {orders.data.list.map((o) => (
                      <tr key={o.id}>
                        <td>{o.id}</td>
                        <td className="meta">{formatDate(o.createdAt)}</td>
                        <td>{o.status}</td>
                        <td>{o.items} items</td>
                        <td><Price value={o.total} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p>
                  <button type="button" className="link-btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
                  {' '}{page} / {totalPages}{' '}
                  <button type="button" className="link-btn" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
                </p>
              </>
            ) : (
              <p className="meta">Loading…</p>
            )}
          </div>

          <div className="panel">
            <h2>Addresses</h2>
            <ul>
              {addresses.data?.map((a) => (
                <li key={a.id}>{a.name}, {a.line1}, {a.city} {a.zip}{a.isDefault && ' (default)'}</li>
              ))}
            </ul>
            <AddressForm />
          </div>

          <div className="panel">
            <h2>Coupons</h2>
            <ul>
              {coupons.data?.map((c) => (
                <li key={c.id}>{c.discount} · {c.title} <span className="meta">until {formatDate(c.expiresAt)}</span></li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
