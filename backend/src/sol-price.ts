import { createCache } from './cache'
import { coingecko } from './coingecko'

const cached = createCache<[number, number][]>(10 * 60_000, 1)

// What SOL cost at any moment (Unix seconds) in the past 90 days, to the hour.
// Swaps paid in SOL are worth what that SOL was worth at the time.
export async function solPriceAt(): Promise<(seconds: number) => number | undefined> {
  const prices = await cached('usd', async () => {
    const chart = await coingecko<{ prices: [number, number][] }>('/coins/solana/market_chart', {
      vs_currency: 'usd',
      days: '90',
    })
    return chart.prices
  }).catch((): [number, number][] => [])
  return (seconds) => {
    const at = seconds * 1000
    let low = 0
    let high = prices.length - 1
    while (low < high) {
      const middle = (low + high) >> 1
      if (prices[middle][0] < at) low = middle + 1
      else high = middle
    }
    const after = prices[low]
    const before = prices[low - 1]
    const nearest = before && at - before[0] < Math.abs(after[0] - at) ? before : after
    // Further off than this and the hour is missing.
    return nearest && Math.abs(nearest[0] - at) <= 3 * 3_600_000 ? nearest[1] : undefined
  }
}
