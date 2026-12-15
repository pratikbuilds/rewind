import { setTimeout as sleep } from 'node:timers/promises'
import { config } from './config'

export const solana = '/onchain/networks/solana'

export interface Resource<T> {
  id?: string
  attributes: T
  relationships?: Record<string, { data: { id: string } }>
}
export interface List<T> {
  data: Resource<T>[]
  meta?: { next_cursor?: string | null }
  included?: { id: string; type: string; attributes: { name?: string } }[]
}
export interface Token {
  address: string
  name: string
  symbol: string
  image_url: string | null
  price_usd: string | null
  market_cap_usd: string | null
  fdv_usd: string | null
  total_reserve_in_usd: string | null
  volume_usd: { h24?: string | null }
}

// A wallet's history is read as dozens of small requests. Only so many are
// open at once, and the rest wait their turn. What nobody is waiting to see
// goes to the back of the line.
const maxOpen = 24
let open = 0
const waiting: (() => void)[] = []
const waitingLater: (() => void)[] = []

async function inTurn<T>(run: () => Promise<T>, later: boolean): Promise<T> {
  if (open < maxOpen) open++
  else await new Promise<void>((resolve) => (later ? waitingLater : waiting).push(resolve))
  try {
    return await run()
  } finally {
    // The place passes straight to the next in line, if there is one.
    const next = waiting.shift() ?? waitingLater.shift()
    if (next) next()
    else open--
  }
}

const retryDelays = [500, 1_500]
const maxRetryDelay = 5_000
// Once retries can't get past a rate limit, asking again only prolongs it.
// Every request fails at once until this time, queued ones included.
const restMs = 5_000
let restingUntil = 0

// How long to wait before trying again, or undefined to give up. CoinGecko's
// own answer wins when it gives one, unless it is too long to keep anyone waiting.
function retryDelay(response: Response, attempt: number) {
  if (response.status !== 429 && response.status < 500) return undefined
  const asked = Number(response.headers.get('retry-after')) * 1000
  if (attempt >= retryDelays.length || asked > maxRetryDelay) return undefined
  return (asked > 0 ? asked : retryDelays[attempt]) + Math.random() * 250
}

// The one place that talks to CoinGecko. The key never leaves this process.
// A rate limit or a server error is tried again. The request keeps its place
// while it waits, so a rate limit slows everything behind it down too.
export async function coingecko<T>(path: string, query: Record<string, string> = {}, later = false): Promise<T> {
  const url = new URL('/api/v3' + path, 'https://pro-api.coingecko.com')
  url.search = new URLSearchParams(query).toString()
  return inTurn(async () => {
    for (let attempt = 0; ; attempt++) {
      if (Date.now() < restingUntil) throw new Error('CoinGecko rate limit reached')
      const response = await fetch(url, {
        headers: { 'x-cg-pro-api-key': config.coingeckoKey, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
      })
      if (response.ok) return (await response.json()) as T
      await response.body?.cancel()
      const delay = retryDelay(response, attempt)
      if (delay === undefined) {
        if (response.status === 429) restingUntil = Date.now() + restMs
        throw new Error(`CoinGecko HTTP ${response.status}`)
      }
      await sleep(delay)
    }
  }, later)
}

// CoinGecko sends most figures as decimal strings and uses null for unknown.
export function amount(value?: string | null) {
  if (value === undefined || value === null || value.trim() === '') return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}
