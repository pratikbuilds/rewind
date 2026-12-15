import type { Context, MiddlewareHandler } from 'hono'
import { config } from './config'

const windowMs = 60_000
// Callers remembered per limit, so a flood of addresses can't fill memory.
const maxCallers = 10_000

// Someone with an IPv6 connection usually holds a whole /64, so it counts as one caller.
function network(ip: string) {
  if (!ip.includes(':')) return ip
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)
  if (mapped) return mapped[1]
  const [head, tail] = ip.split('::')
  const start = head ? head.split(':') : []
  const end = tail ? tail.split(':') : []
  const groups =
    tail === undefined ? start : [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end]
  return groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':')
}

// A client can write anything in X-Forwarded-For. Only the last entry, added
// by the host's own proxy, can be believed, and only when there is a proxy.
// Some hosts add their own address there and put the caller in another header.
function caller(c: Context) {
  const header = config.trustProxy === '1' ? 'x-forwarded-for' : config.trustProxy
  const forwarded = header ? c.req.header(header)?.split(',').at(-1)?.trim() : undefined
  // Bun hands the app its server, which knows who is connected.
  const server = c.env as { requestIP?: (request: Request) => { address: string } | null } | undefined
  return network(forwarded || server?.requestIP?.(c.req.raw)?.address || 'unknown')
}

// Allows each caller so many requests a minute to the routes that share this limit.
export function rateLimit(perMinute: number): MiddlewareHandler {
  const callers = new Map<string, { count: number; resetAt: number }>()
  return async (c, next) => {
    const key = caller(c)
    const now = Date.now()
    let entry = callers.get(key)
    if (!entry || entry.resetAt <= now) {
      // Re-adding moves the caller to the end, so the first is always the oldest window.
      callers.delete(key)
      if (callers.size >= maxCallers) callers.delete(callers.keys().next().value!)
      entry = { count: 0, resetAt: now + windowMs }
      callers.set(key, entry)
    }
    if (++entry.count > perMinute) {
      c.header('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)))
      return c.json({ error: 'Too many requests. Try again in a minute.' }, 429)
    }
    await next()
  }
}
