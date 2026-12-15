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

const daySeconds = 86_400
// CoinGecko accepts at most 30 days per request, so longer history is read
// as consecutive windows, newest first.
export const windowDays = 30

export function historyWindows(nowSeconds: number, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    from: String(nowSeconds - (i + 1) * windowDays * daySeconds),
    to: String(nowSeconds - i * windowDays * daySeconds),
  }))
}

// `failed` marks rows cut short by an error, which asking again may fix.
export type Collected<T> = { rows: T[]; complete: boolean; failed?: boolean }

// Follows cursors within each window. Stops at the page budget or the first
// failed request and reports the result as incomplete so the app can say so.
export async function collect<T>(
  fetchPage: (query: Record<string, string>) => Promise<Page<T>>,
  windows: { from: string; to: string }[],
  { perPage = 300, maxPages = 8 } = {},
): Promise<Collected<T>> {
  const rows = new Map<string, T>()
  let budget = maxPages
  for (const [index, window] of windows.entries()) {
    let cursor: string | undefined
    do {
      if (!budget) return { rows: [...rows.values()], complete: false }
      budget--
      let page: Page<T>
      try {
        page = await fetchPage({ ...window, per_page: String(perPage), ...(cursor ? { cursor } : {}) })
      } catch (error) {
        // Nothing loaded at all is a failure. Anything less is partial history.
        if (!index && !cursor) throw error
        return { rows: [...rows.values()], complete: false, failed: true }
      }
      // Adjacent windows share a boundary second and a retried cursor can
      // repeat rows. Identical rows are the same indexed movement.
      for (const { id, attributes } of page.data) rows.set(id ?? JSON.stringify(attributes), attributes)
      cursor = page.meta?.next_cursor ?? undefined
    } while (cursor)
  }
  return { rows: [...rows.values()], complete: true }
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
