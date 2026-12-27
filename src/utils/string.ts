/** 字符串工具 */

/** 截断：truncate('VEVOR Diesel Heater', 10) → "VEVOR Dies…" */
export function truncate(s: string, max: number, suffix = '…'): string {
  return s.length > max ? s.slice(0, max) + suffix : s
}

/** 生成 URL slug：slugify('VEVOR Diesel Heater 8KW!') → "vevor-diesel-heater-8kw" */
export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** 安全解码 URL 片段，非法编码时原样返回 */
export function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/**
 * 搜索词 ↔ URL slug（与线上一致：/s/small-electric-space-heater）
 *   keywordToSlug('Small Electric  Space Heater') → 'small-electric-space-heater'
 *   keywordFromSlug('small-electric-space-heater') → 'small electric space heater'
 * 只保留字母、数字（含各语言字母，如 ü、é），其余字符都变成连字符。
 * 注意：原本带连字符的词（12-24v）还原后会变成空格（12 24v），与线上行为一致，Java 搜索需要兼容。
 */
export function keywordToSlug(keyword: string): string {
  return keyword
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
}

export function keywordFromSlug(slug: string): string {
  return safeDecode(slug).replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
}
