'use client'

/** 连根布局都渲染失败时的兜底页面，必须自带 <html> 和 <body> */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'sans-serif', padding: 24 }}>
        <h1>Something went wrong</h1>
        <button type="button" onClick={reset}>Try again</button>
      </body>
    </html>
  )
}
