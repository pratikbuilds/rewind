import { expect, test } from 'bun:test'
import { exampleRecord } from '../features/rewind/data/example'
import { againstDoingNothing, bestAndWorstCalls, joinWalletParts, settleAlerts } from '../shared/rewind-model'
import { createCache } from '../backend/src/cache'
import { collect } from '../backend/src/history'
import { Hono } from 'hono'
import { rateLimit } from '../backend/src/rate-limit'

test('the labeled December example demonstrates gains, losses and a comparison with holding', () => {
  const { assets, events } = exampleRecord
  const month = events.filter((event) => event.time.startsWith('2026-12'))
  const { best, worst } = bestAndWorstCalls(month, assets)
  expect(best.gainUsd).toBeGreaterThan(0)
  expect(worst.gainUsd).toBeLessThan(0)
  expect(againstDoingNothing(month, assets).swaps).toBeGreaterThanOrEqual(5)
  expect(events.some((event) => event.signature)).toBe(false)
})

test('one swap below the holding benchmark still shows a loss', () => {
  const { assets, events } = exampleRecord
  const { worst } = bestAndWorstCalls(events, assets)
  expect(bestAndWorstCalls([worst.event], assets).worst?.gainUsd).toBe(worst.gainUsd)
})

test('missing prices are excluded from the holding comparison', () => {
  const { assets, events } = exampleRecord
  const swap = events.find((event) => event.kind === 'swap')
  const unknown = { ...swap, movements: [{ ...swap.movements[0], mint: 'unknown' }, swap.movements[1]] }
  const result = againstDoingNothing([...events, unknown], assets)
  expect(result.skipped).toBe(1)
  expect(result.gainUsd).toBe(againstDoingNothing(events, assets).gainUsd)
})

test('an indexed transaction takes precedence over duplicate native history', () => {
  const event = { ...exampleRecord.events[0], signature: 'demo' }
  const part = { events: [event], assets: [], complete: true, available: true, observedAt: event.time }
  const record = joinWalletParts(
    { recent: part, older: part, native: { ...part, events: [{ ...event, id: 'other' }] } },
    [],
  )
  expect(record.events).toHaveLength(1)
})

for (const [metric, field] of Object.entries({
  price: 'priceUsd',
  liquidity: 'liquidityUsd',
  holders: 'holders',
  top10: 'top10Percent',
})) {
  test(metric + ' alerts ignore unavailable quotes and fire once on the right mint', () => {
    const alert = { mint: 'a', metric, target: 10, direction: 'above' }
    const quotes = [{ mint: 'a', [field]: 11 }]
    expect(settleAlerts([alert], [{ mint: 'b', [field]: 11 }], 't').changed).toBe(false)
    expect(settleAlerts([alert], [{ mint: 'a' }], 't').changed).toBe(false)
    const first = settleAlerts([alert], quotes, 't')
    expect(first.fired).toHaveLength(1)
    expect(settleAlerts(first.alerts, quotes, 't2').fired).toHaveLength(0)
    const reset = settleAlerts([{ ...alert, past: true }], [{ mint: 'a', [field]: 8 }], 't3')
    expect(reset.fired).toHaveLength(0)
    expect(settleAlerts(reset.alerts, quotes, 't4').fired).toHaveLength(1)
  })
}

test('a re-used cursor cannot silently truncate the record', async () => {
  const result = await collect(
    async () => ({ data: [{ id: 'one', attributes: 1 }], meta: { next_cursor: 'more' } }),
    [{ from: '1', to: '2' }],
    { maxPages: 2 },
  )
  expect(result.rows).toEqual([1])
  expect(result.complete).toBe(false)
})

test('cache shares a pending read and evicts failures', async () => {
  const cache = createCache(1000, 10)
  const first = cache('a', async () => 1)
  expect(cache('a', async () => 2)).toBe(first)
  await expect(
    cache('b', async () => {
      throw Error('offline')
    }),
  ).rejects.toThrow()
  expect(await cache('b', async () => 3)).toBe(3)
})

test('rate limiting returns a retry interval', async () => {
  const app = new Hono()
  app.get('/', rateLimit(1), (c) => c.text('ok'))
  expect((await app.request('/')).status).toBe(200)
  const second = await app.request('/')
  expect(second.status).toBe(429)
  expect(Number(second.headers.get('Retry-After'))).toBeGreaterThan(0)
})
