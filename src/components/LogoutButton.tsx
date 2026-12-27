'use client'

import { authApi } from '@/apis/auth'
import { href } from '@/config/routes'
import { navigate } from '@/lib/navigate'

export function LogoutButton() {
  async function logout() {
    await authApi.logout().catch(() => undefined)
    navigate(href.home(), { replace: true })
  }
  return (
    <button type="button" className="link-btn" onClick={logout}>
      Sign out
    </button>
  )
}
