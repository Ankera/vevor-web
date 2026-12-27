'use client'

import { useMemo, useState, type FormEvent } from 'react'
import { searchApi } from '@/apis/search'
import { href } from '@/config/routes'
import { navigate } from '@/lib/navigate'
import { isCancel } from '@/lib/request/client'
import { debounce } from '@/utils'

/**
 * 两端共用：输入关键词 → /s/<keyword>
 * AJAX 示例：输入时请求 /api/bff/search/suggest（防抖 200ms + 自动取消上一次请求）
 */
export function SearchBox({ className }: { className?: string }) {
  const [keyword, setKeyword] = useState('')
  const [suggestions, setSuggestions] = useState<string[]>([])

  const loadSuggestions = useMemo(
    () =>
      debounce((kw: string) => {
        if (!kw) return setSuggestions([])
        searchApi
          .suggest(kw)
          .then(setSuggestions)
          .catch((e) => {
            if (!isCancel(e)) setSuggestions([]) // 被取消的请求直接忽略
          })
      }, 200),
    [],
  )

  function go(kw: string) {
    const v = kw.trim()
    if (!v) return
    setSuggestions([])
    navigate(href.search(v)) // 整页跳转（多页站）
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    go(keyword)
  }

  return (
    <form className={`search-box ${className ?? ''}`} onSubmit={onSubmit}>
      <input
        value={keyword}
        onChange={(e) => {
          setKeyword(e.target.value)
          loadSuggestions(e.target.value.trim())
        }}
        onBlur={() => setTimeout(() => setSuggestions([]), 150)}
        placeholder="Search VEVOR"
      />
      <button type="submit">Search</button>
      {suggestions.length > 0 && (
        <ul className="suggest">
          {suggestions.map((s) => (
            <li key={s}>
              <button type="button" onMouseDown={() => go(s)}>{s}</button>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
