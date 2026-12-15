interface Options<T> {
  // How much of the limit a value takes up. One each, unless told otherwise.
  size?: (value: T) => number
}

// A small in-memory cache. Concurrent callers share one upstream request,
// failures are never kept, and the oldest entries go when the cache is full.
export function createCache<T>(ttlMs: number, limit: number, { size = () => 1 }: Options<T> = {}) {
  const entries = new Map<string, { expiresAt: number; size: number; value: Promise<T> }>()
  let total = 0
  const drop = (key: string) => {
    total -= entries.get(key)?.size ?? 0
    entries.delete(key)
  }
  // `keepMs` lets a loaded value say how long it stays good, in place of the usual time.
  return function cached(key: string, load: () => Promise<T>, keepMs?: (value: T) => number) {
    const found = entries.get(key)
    if (found && found.expiresAt > Date.now()) return found.value
    drop(key)
    const value = load()
    const entry = { expiresAt: Date.now() + ttlMs, size: 1, value }
    entries.set(key, entry)
    total += entry.size
    const trim = () => {
      for (const oldest of entries.keys()) {
        if (total <= limit) break
        drop(oldest)
      }
    }
    trim()
    value.then(
      (loaded) => {
        if (entries.get(key) !== entry) return
        if (keepMs) entry.expiresAt = Date.now() + keepMs(loaded)
        total += size(loaded) - entry.size
        entry.size = size(loaded)
        trim()
      },
      () => entries.get(key) === entry && drop(key),
    )
    return value
  }
}
