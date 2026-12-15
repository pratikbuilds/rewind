import type { Mood } from '../../shared/rewind-model'
import { createCache } from './cache'
import { coingecko } from './coingecko'

const cached = createCache<Mood>(3_600_000, 1)

// CoinGecko's daily fear and greed index for the 90 days a record covers.
export function readMood() {
  return cached('90', async () => {
    const result = await coingecko<{ fear_and_greed: [number, number, string][] }>('/global/fear_and_greed_chart', {
      days: '90',
    })
    const mood: Mood = {}
    for (const [time, value, label] of result.fear_and_greed)
      mood[new Date(time).toISOString().slice(0, 10)] = { value, label }
    return mood
  })
}
