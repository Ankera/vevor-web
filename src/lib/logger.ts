/**
 * 服务端结构化日志（docs/logging.md）
 *
 *   logger.info('java.request', { url, status, ms })
 *   logger.error('bff.error', { path }, err)
 *
 * 生产环境：每条日志一行 JSON 输出到 stdout，由 EKS 上的 Fluent Bit 收集到 Elasticsearch（与 Java 同一套 ES / Kibana）。
 * 开发环境：输出易读的单行文本。
 * 每条日志自动带上：@timestamp、level、msg、service、platform（pc / m）、version（GIT_SHA）、requestId（如果在请求上下文里）。
 *
 * 级别：LOG_LEVEL=debug | info | warn | error（默认 info）
 */
import { AsyncLocalStorage } from 'node:async_hooks'

type Level = 'debug' | 'info' | 'warn' | 'error'
type Fields = Record<string, unknown>

const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }
const minLevel = LEVELS[(process.env.LOG_LEVEL as Level) ?? 'info'] ?? LEVELS.info
const isProd = process.env.NODE_ENV === 'production'

const base = {
  service: 'vevor-web',
  env: process.env.APP_ENV || 'local',
  platform: process.env.APP_PLATFORM || 'all',
  version: process.env.GIT_SHA || 'dev',
}

/** 请求上下文：BFF 接口里用 runWithContext 包一层，之后这次请求里打的所有日志（包括调 Java）都带 requestId */
export type LogContext = { requestId: string; [k: string]: unknown }
const als = new AsyncLocalStorage<LogContext>()

export function runWithContext<T>(ctx: LogContext, fn: () => T): T {
  return als.run(ctx, fn)
}

export function getLogContext(): LogContext | undefined {
  return als.getStore()
}

/** 需要脱敏的字段：不打进日志 */
const SECRET_KEYS = /pass(word)?|token|authorization|cookie|secret|card|cvv/i

function sanitize(fields: Fields): Fields {
  const out: Fields = {}
  for (const [k, v] of Object.entries(fields)) out[k] = SECRET_KEYS.test(k) ? '[REDACTED]' : v
  return out
}

function serializeError(err: unknown) {
  if (!(err instanceof Error)) return { message: String(err) }
  const e = err as Error & { status?: number; code?: unknown; digest?: string }
  return { name: e.name, message: e.message, status: e.status, code: e.code, digest: e.digest, stack: e.stack }
}

function write(level: Level, msg: string, fields: Fields = {}, err?: unknown) {
  if (LEVELS[level] < minLevel) return
  const entry = {
    '@timestamp': new Date().toISOString(), // Elasticsearch / Kibana 默认的时间字段
    level,
    msg,
    ...base,
    ...als.getStore(),
    ...sanitize(fields),
    ...(err !== undefined ? { err: serializeError(err) } : {}),
  }
  const out = level === 'error' || level === 'warn' ? process.stderr : process.stdout
  if (isProd) {
    out.write(JSON.stringify(entry) + '\n')
  } else {
    const rest: Record<string, unknown> = { ...entry }
    for (const k of ['@timestamp', 'level', 'msg', 'service', 'version']) delete rest[k]
    const { '@timestamp': time, level: l, msg: m } = entry
    const extra = Object.keys(rest).length ? ' ' + JSON.stringify(rest) : ''
    out.write(`${time.slice(11, 23)} ${l.toUpperCase().padEnd(5)} ${m}${extra}\n`)
  }
}

export const logger = {
  debug: (msg: string, fields?: Fields) => write('debug', msg, fields),
  info: (msg: string, fields?: Fields) => write('info', msg, fields),
  warn: (msg: string, fields?: Fields, err?: unknown) => write('warn', msg, fields, err),
  error: (msg: string, fields?: Fields, err?: unknown) => write('error', msg, fields, err),
}

/** 慢请求阈值（毫秒）：超过记 warn */
export const SLOW_MS = Number(process.env.LOG_SLOW_MS) || 1000
