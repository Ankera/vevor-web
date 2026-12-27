import { notFound } from 'next/navigation'

/** 路由表没匹配上的 URL 都会被 proxy 指到这里，统一返回 404（使用 not-found.tsx 渲染） */
export default function CatchAll() {
  notFound()
}
