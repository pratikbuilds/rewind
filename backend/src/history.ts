import { shortAddress, type Asset, type WalletEvent } from '../../shared/rewind-model'
import { amount } from './coingecko'

export interface Page<T> {
  data: { id?: string; attributes: T }[]
  meta?: { next_cursor?: string | null }
}
export interface Trade {
  tx_hash: string
  block_timestamp: string
  from_token_address: string
  to_token_address: string
  from_token_amount: string
  to_token_amount: string
  price_from_in_usd: string | null
  price_to_in_usd: string | null
  pool_dex: string
  volume_in_usd: string | null
}
export interface Transfer {
  tx_hash: string
  block_timestamp: string
  token_address: string
  symbol: string | null
  name: string | null
  direction: 'in' | 'out'
  amount: string | null
}

// `failed` marks rows cut short by an error, which asking again may fix.
export type Collected<T> = { rows: T[]; complete: boolean; failed?: boolean }

const perPage = 300
const pagesEach = 4
// How many stretches of one window are read side by side.
const abreast = 4
const seconds = (row: { block_timestamp: string }) => Math.floor(Date.parse(row.block_timestamp) / 1000)

// Reads everything between two times, newest first. CoinGecko hands out pages
// one after another, each naming the next, so a busy wallet read that way takes
// as long as all its pages added up. The first page shows how busy the wallet
// is. What is left is then cut into stretches of a few pages each, and
// those are read side by side.
// Stops when the budget is spent or a request fails. The rows kept then run without
// a gap from the newest back, and the result says it is incomplete.
export async function readWindow<T extends { block_timestamp: string }>(
  fetchPage: (query: Record<string, string>) => Promise<Page<T>>,
  from: number,
  to: number,
  maxPages: number,
): Promise<Collected<T>> {
  const rows = new Map<string, T>()
  // Counted in rows, since stretches rarely end on a full page. A fifth more
  // requests is the most it can cost.
  let budget = maxPages * perPage
  let requests = Math.ceil(maxPages * 1.2)

  // One stretch, following its cursors for up to `limit` pages.
  const read = async (start: number, end: number, limit: number) => {
    const found = new Map<string, T>()
    let cursor: string | undefined
    let oldest = end
    for (let page = 0; page < limit; page++) {
      if (page && requests <= 0) break
      requests--
      const { data, meta } = await fetchPage({
        from: String(start),
        to: String(end),
        per_page: String(perPage),
        ...(cursor ? { cursor } : {}),
      })
      budget -= data.length
      for (const { id, attributes } of data) {
        // Stretches share a boundary second. Identical rows are the same movement.
        found.set(id ?? JSON.stringify(attributes), attributes)
        oldest = Math.min(oldest, seconds(attributes))
      }
      cursor = meta?.next_cursor ?? undefined
      if (!cursor) return { found, oldest: start, done: true }
    }
    return { found, oldest, done: false }
  }
  const keep = (found: Map<string, T>) => found.forEach((row, id) => rows.set(id, row))
  const result = (complete: boolean, failed?: boolean) => ({ rows: [...rows.values()], complete, failed })

  // Nothing loaded at all is a failure. Anything less is partial history.
  const first = await read(from, to, 1)
  keep(first.found)
  if (first.done) return result(true)
  let end = first.oldest
  // Seconds of history that fill one stretch.
  let stretch = Math.max(1, (to - end) * pagesEach)

  while (budget > 0 && requests > 0) {
    const count = Math.min(abreast, Math.ceil(budget / (pagesEach * perPage)), Math.floor((end - from) / stretch))
    const edges = Array.from({ length: count + 1 }, (_, i) => end - i * stretch)
    // The last read looks at everything older than the stretches. It finishes
    // a wallet that was only busy for a while, and otherwise shows how busy
    // the next stretches are.
    const reads = await Promise.allSettled([
      ...edges.slice(0, -1).map((edge, i) => read(edges[i + 1], edge, Infinity)),
      read(from, edges[count], count ? 1 : 2),
    ])
    for (const settled of reads) {
      if (settled.status === 'rejected') return result(false, true)
      keep(settled.value.found)
      // Only the last read may stop early. A gap anywhere else ends the record there.
      if (!settled.value.done && settled !== reads[count]) return result(false)
    }
    const last = reads[count]
    if (last.status === 'rejected' || last.value.done) return result(true)
    // A whole read inside one second can't be split any further.
    if (last.value.oldest >= edges[count]) return result(false)
    stretch = Math.max(1, Math.round(((edges[count] - last.value.oldest) * pagesEach) / (count ? 1 : 2)))
    end = last.value.oldest
  }
  return result(false)
}

// Trades carry a DEX id such as `raydium-clmm`. Without CoinGecko's display
// name, the id is at least capitalised.
const titled = (id: string) => id.replaceAll(/[-_]/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase())

export function assemble(trades: Trade[], transfers: Transfer[], dexNames = new Map<string, string>()) {
  const assets = new Map<string, Asset>()
  const addAsset = (mint: string, fields: Partial<Asset> = {}) =>
    assets.set(mint, { mint, symbol: shortAddress(mint), name: shortAddress(mint), ...assets.get(mint), ...fields })

  const events = new Map<string, WalletEvent>()
  for (const trade of trades) {
    const id = trade.tx_hash
    const venue = dexNames.get(trade.pool_dex) ?? titled(trade.pool_dex)
    const event = events.get(id) ?? {
      id,
      signature: id,
      time: trade.block_timestamp,
      kind: 'swap',
      venue,
      movements: [],
      tradeValueUsd: amount(trade.volume_in_usd),
    }
    if (events.has(id)) {
      event.tradeValueUsd = undefined
      if (event.venue !== venue) event.venue = undefined
    }
    event.movements.push(
      {
        mint: trade.from_token_address,
        amount: trade.from_token_amount,
        direction: 'out',
        referenceUsd: amount(trade.price_from_in_usd),
      },
      {
        mint: trade.to_token_address,
        amount: trade.to_token_amount,
        direction: 'in',
        referenceUsd: amount(trade.price_to_in_usd),
      },
    )
    events.set(id, event)
    addAsset(trade.from_token_address)
    addAsset(trade.to_token_address)
  }
  for (const transfer of transfers) {
    const id = transfer.tx_hash
    if (events.get(id)?.kind === 'swap') continue
    const kind = transfer.direction === 'in' ? 'receive' : 'send'
    const eventKey = `${id}:${kind}`
    const event = events.get(eventKey) ?? {
      id: eventKey,
      signature: id,
      time: transfer.block_timestamp,
      kind,
      movements: [],
    }
    event.movements.push({ mint: transfer.token_address, amount: transfer.amount, direction: transfer.direction })
    events.set(eventKey, event)
    addAsset(transfer.token_address, {
      name: transfer.name || shortAddress(transfer.token_address),
      symbol: transfer.symbol || shortAddress(transfer.token_address),
    })
  }
  return { events: [...events.values()].sort((a, b) => b.time.localeCompare(a.time)), assets }
}
