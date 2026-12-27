'use client'

/**
 * 页面渲染出错时显示（例如 Java 接口超时、返回异常）。保留外层 PC / M 布局（页头、TabBar）。
 * 错误信息不展示给用户，只上报（接入 Sentry 后在 useEffect 里 captureException）。
 */
import { useEffect } from 'react'

export default function ErrorView({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error) // TODO: 上报到 Sentry
  }, [error])

  return (
    <section>
      <h1>Something went wrong</h1>
      <p className="meta">Please try again later.{error.digest ? ` (ref: ${error.digest})` : ''}</p>
      <button type="button" className="link-btn" onClick={reset}>
        Try again
      </button>
    </section>
  )
}
