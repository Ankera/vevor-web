'use client'

import { useState } from 'react'

/** SKU: xxx  [Copy]（线上详情页顶部） */
export function SkuCopy({ sku }: { sku: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <p className="sku">
      SKU: <span>{sku}</span>{' '}
      <button
        type="button"
        className="link-btn"
        onClick={async () => {
          await navigator.clipboard?.writeText(sku).catch(() => undefined)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
      <span className="visually-hidden" aria-live="polite">{copied ? 'SKU copied' : ''}</span>
    </p>
  )
}
