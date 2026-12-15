import {
  netMovements,
  shortAddress,
  wrappedSol,
  type Asset,
  type LatestSwap,
  type WalletPart,
  type WalletPartName,
} from '../../shared/rewind-model'
import { isAddress } from './address'
import { createCache } from './cache'
import { config } from './config'
import { amount, coingecko, solana, type List, type Resource, type Token } from './coingecko'
import { readNative } from './helius'
import { assemble, readWindow, type Collected, type Page, type Trade, type Transfer } from './history'
import { coinIds } from './daily-market'
import { rememberIcon } from './icons'
import { solPriceAt } from './sol-price'

interface Pnl {
  address: string
  symbol: string
  name: string
  realized_pnl_usd: string | null
  unrealized_pnl_usd: string | null
}

const day = 86_400
// The record covers 90 days: the newest 30 first, then the 60 before.
const spans: Record<Exclude<WalletPartName, 'newest' | 'native'>, [from: number, to: number]> = {
  recent: [30, 0],
  older: [90, 30],
}
// CoinGecko takes at most 30 days a request. Slices are shorter, so that each
// gets its own page budget and they can be read side by side. They start on fixed UTC days,
// the same for every request, so a finished one can be kept and reused.
// Seven fixed windows at most for 90 days, shared across recent and older.
// Busy wallets can still use the same page budget per day.
const sliceSeconds = 15 * day
const maxPages = 30
// A finished slice is read again for an hour, in case CoinGecko indexes its
// last transactions late. After that it is kept for six.
const settleSeconds = 3_600
const settledMs = 6 * 3_600_000
const unsettledMs = 60_000
// Limited by rows held, since a trading bot's slice can have thousands.
const sliceCache = createCache<Collected<Trade | Transfer>>(unsettledMs, 100_000, {
  size: (slice) => 1 + slice.rows.length,
})

// DEX display names change rarely, so one read serves a day.
const dexCache = createCache<Map<string, string>>(86_400_000, 1)
function dexNames() {
  return dexCache('solana', async () => {
    const names = new Map<string, string>()
    for (let page = 1; page <= 5; page++) {
      const list = await coingecko<List<{ name?: string }>>(`${solana}/dexes`, { page: String(page) })
      for (const { id, attributes } of list.data) if (id && attributes.name) names.set(id, attributes.name)
      if (list.data.length < 100) break
    }
    return names
  }).catch(() => new Map<string, string>())
}

// P&L is all-time, so the two halves of a record share one read.
const pnlCache = createCache<Pnl[]>(60_000, 64)
const walletPnl = (address: string) =>
  pnlCache(address, async () => {
    const result = await coingecko<{ data: Resource<{ token_stats: Pnl[] }> }>(`/onchain/wallets/${address}/pnl`, {
      networks: 'solana',
      per_page: '100',
    })
    return result.data.attributes.token_stats
  }).catch(() => [])

// CoinGecko refuses an end time in the future, so today's slice stops at now.
function readSlice<T extends Trade | Transfer>(path: string, start: number, now: number): Promise<Collected<T>> {
  const end = start + sliceSeconds
  const settled = now > end + settleSeconds
  // Whichever part asks first, a slice the past 30 days need is never put off.
  const later = end <= now - spans.recent[0] * day
  const slice = sliceCache(
    `${path}:${start}`,
    () =>
      readWindow((query) => coingecko<Page<Trade | Transfer>>(path, query, later), start, Math.min(end, now), maxPages),
    (result) => (settled && !result.failed ? settledMs : unsettledMs),
  )
  return slice as Promise<Collected<T>>
}

// Reads every slice a span touches at once, then trims to the span itself.
// One failed or cut-short slice makes the result incomplete. Nothing at all
// is an error.
async function collectSpan<T extends Trade | Transfer>(
  path: string,
  now: number,
  [fromDays, toDays]: [number, number],
): Promise<Collected<T>> {
  const from = now - fromDays * day
  const to = now - toDays * day
  const starts: number[] = []
  for (let start = Math.floor(from / sliceSeconds) * sliceSeconds; start < to; start += sliceSeconds) starts.push(start)
  const results = await Promise.allSettled(
    starts.map(async (start) => {
      const slice = await readSlice<T>(path, start, now)
      // A row on the second two slices share belongs to the later one.
      const first = Math.max(from, start)
      const last = toDays ? Math.min(to, start + sliceSeconds) : start + sliceSeconds
      const rows = slice.rows.filter((row) => {
        const time = Date.parse(row.block_timestamp) / 1000
        return time >= first && time < last
      })
      return { ...slice, rows }
    }),
  )
  const read = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
  if (!read.length) throw new Error('No wallet history')
  return {
    rows: read.flatMap((result) => result.rows),
    complete: read.length === starts.length && read.every((result) => result.complete),
  }
}

// One page of the past 30 days, so a busy wallet has something to show while
// the rest is read. For most wallets that one page is the whole month.
async function collectNewest<T extends Trade | Transfer>(path: string, now: number): Promise<Collected<T>> {
  const page = await coingecko<Page<T>>(path, {
    from: String(now - spans.recent[0] * day),
    to: String(now),
    per_page: '300',
  })
  return { rows: page.data.map((row) => row.attributes), complete: !page.meta?.next_cursor }
}

// Swaps and token transfers for one span of the record, or just the newest of
// them, from CoinGecko, with every asset they touch priced and described.
async function readIndexed(address: string, span?: [number, number]): Promise<WalletPart> {
  const wallet = `${solana}/wallets/${address}`
  const now = Math.floor(Date.now() / 1000)
  const [trades, transfers, pnl, venues, solPrice] = await Promise.all([
    span ? collectSpan<Trade>(wallet + '/trades', now, span) : collectNewest<Trade>(wallet + '/trades', now),
    span
      ? collectSpan<Transfer>(wallet + '/transfers', now, span)
      : collectNewest<Transfer>(wallet + '/transfers', now),
    walletPnl(address),
    dexNames(),
    solPriceAt(),
  ])
  const { events, assets } = assemble(trades.rows, transfers.rows, venues, solPrice)
  const describe = (mint: string, fields: Partial<Asset>) =>
    assets.set(mint, { mint, symbol: shortAddress(mint), name: shortAddress(mint), ...assets.get(mint), ...fields })

  // P&L can list tokens with no activity in this span. Only assets that
  // appear on the record are annotated.
  for (const row of pnl) {
    if (!assets.has(row.address)) continue
    describe(row.address, {
      symbol: row.symbol,
      name: row.name,
      realizedPnlUsd: amount(row.realized_pnl_usd),
      unrealizedPnlUsd: amount(row.unrealized_pnl_usd),
    })
  }

  const mints = [...assets.keys()].filter(isAddress)
  const batches = Array.from({ length: Math.ceil(mints.length / 30) }, (_, i) => mints.slice(i * 30, (i + 1) * 30))
  const tokenLists = await Promise.all(
    batches.map((batch) => coingecko<List<Token>>(`${solana}/tokens/multi/${batch.join(',')}`).catch(() => null)),
  )
  for (const list of tokenLists) {
    for (const { attributes: token } of list?.data ?? []) {
      describe(token.address, {
        name: token.name,
        symbol: token.symbol,
        image: rememberIcon(token.address, token.image_url),
        priceUsd: amount(token.price_usd),
        liquidityUsd: amount(token.total_reserve_in_usd),
        volume24hUsd: amount(token.volume_usd?.h24),
        marketCapUsd: amount(token.market_cap_usd),
        fdvUsd: amount(token.fdv_usd),
      })
    }
  }
  // The token endpoint sometimes has no price for a token it knows, USDC
  // included. Ask the price endpoints for whatever is still missing.
  const unpriced = mints.filter((mint) => assets.get(mint)?.priceUsd === undefined)
  const listed = unpriced.flatMap((mint) => coinIds.get(mint) ?? [])
  const [coins, onchain] = await Promise.all([
    listed.length
      ? coingecko<Record<string, { usd?: number }>>('/simple/price', {
          ids: listed.join(','),
          vs_currencies: 'usd',
        }).catch(() => null)
      : null,
    unpriced.length
      ? coingecko<{ data: { attributes: { token_prices?: Record<string, string | null> } } }>(
          `/onchain/simple/networks/solana/token_price/${unpriced.slice(0, 30).join(',')}`,
        ).catch(() => null)
      : null,
  ])
  for (const mint of unpriced) {
    const priceUsd = coins?.[coinIds.get(mint) ?? '']?.usd ?? amount(onchain?.data.attributes.token_prices?.[mint])
    if (priceUsd !== undefined) describe(mint, { priceUsd })
  }
  return {
    events,
    assets: [...assets.values()],
    observedAt: new Date().toISOString(),
    complete: trades.complete && transfers.complete,
    available: true,
  }
}

// Native SOL transfers and staking, which CoinGecko does not index, from
// Helius. It is slow for a busy wallet, so it never holds up the rest.
async function readNativePart(address: string): Promise<WalletPart> {
  const observedAt = new Date().toISOString()
  if (!config.heliusKey) return { events: [], assets: [], observedAt, complete: false, available: false }
  const since = Math.floor(Date.now() / 1000) - spans.older[0] * day
  const native = await readNative(address, since, {
    maxPages: 30,
    budgetMs: 12_000,
    solPrice: await solPriceAt(),
  })
  return {
    events: native.events,
    // The app already has SOL's price from the indexed parts when the wallet traded it.
    assets: native.events.length ? [{ mint: wrappedSol, symbol: 'SOL', name: 'Solana' }] : [],
    observedAt,
    complete: native.complete,
    available: true,
  }
}

// The newest swap of the past 30 days. One page each of trades and transfers,
// so watching a wallet costs three requests rather than its whole record.
export async function readLatestSwap(address: string): Promise<LatestSwap> {
  const now = Math.floor(Date.now() / 1000)
  const newest = <T>(path: string) =>
    coingecko<Page<T>>(`${solana}/wallets/${address}/${path}`, {
      from: String(now - 30 * day),
      to: String(now),
      per_page: '50',
    }).then((page) => page.data.map((row) => row.attributes))
  const [trades, transfers, venues, solPrice] = await Promise.all([
    newest<Trade>('trades'),
    // Without them the swap still shows, as its pools saw it.
    newest<Transfer>('transfers').catch(() => []),
    dexNames(),
    solPriceAt(),
  ])
  const { events, assets } = assemble(trades, transfers, venues, solPrice)
  const event = events.find(({ kind }) => kind === 'swap')
  if (!event) return { assets: [] }
  const mints = [...new Set(netMovements(event).map((movement) => movement.mint))]
  const tokens = await coingecko<List<Token>>(`${solana}/tokens/multi/${mints.join(',')}`).catch(() => null)
  for (const { attributes: token } of tokens?.data ?? [])
    assets.set(token.address, {
      mint: token.address,
      name: token.name,
      symbol: token.symbol,
      image: rememberIcon(token.address, token.image_url),
    })
  return { event, assets: mints.flatMap((mint) => assets.get(mint) ?? []) }
}

export const readWalletPart = (address: string, part: WalletPartName) =>
  part === 'native' ? readNativePart(address) : readIndexed(address, part === 'newest' ? undefined : spans[part])
