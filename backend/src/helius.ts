import type { WalletEvent } from '../../shared/rewind-model'
import { config } from './config'

export const nativeSol = 'So11111111111111111111111111111111111111112'
const lamports = 1_000_000_000
// Below this a transfer is rent, a tip or address-poisoning dust, not a moment worth showing.
const smallest = 100_000

// One parsed transaction from Helius, with only the fields the record needs.
export interface Parsed {
  signature: string
  timestamp: number
  type: string
  source: string
  fee: number
  feePayer: string
  transactionError: unknown
  nativeTransfers?: { fromUserAccount: string | null; toUserAccount: string | null; amount: number }[]
  tokenTransfers?: { fromUserAccount: string | null; toUserAccount: string | null }[]
  accountData?: { account: string; nativeBalanceChange: number }[]
}

const sol = (amount: number) => String(Math.abs(amount) / lamports)

// Native SOL transfers and staking for one wallet. CoinGecko indexes swaps
// and token transfers but neither of these, so they are read from Helius.
export function nativeEvents(rows: Parsed[], wallet: string): WalletEvent[] {
  const events: WalletEvent[] = []
  for (const row of rows) {
    if (row.transactionError) continue
    const event = (kind: WalletEvent['kind'], change: number, venue?: string) =>
      events.push({
        id: `native:${row.signature}`,
        time: new Date(row.timestamp * 1000).toISOString(),
        kind,
        venue,
        signature: row.signature,
        movements: [{ mint: nativeSol, amount: sol(change), direction: change > 0 ? 'in' : 'out' }],
      })

    if (row.source === 'STAKE_PROGRAM') {
      // The wallet's own balance change, without the network fee it paid.
      const balance = row.accountData?.find(({ account }) => account === wallet)?.nativeBalanceChange ?? 0
      const change = balance + (row.feePayer === wallet ? row.fee : 0)
      if (change <= -smallest) event('stake', change, 'Native staking')
      else if (change >= smallest) event('receive', change, 'Stake withdrawal')
      continue
    }

    // A plain SOL transfer. Anything that also moves a token for this wallet
    // is already on the record from CoinGecko, and its SOL is only rent.
    if (row.type !== 'TRANSFER' || row.source !== 'SYSTEM_PROGRAM') continue
    const touchesTokens = row.tokenTransfers?.some((t) => t.fromUserAccount === wallet || t.toUserAccount === wallet)
    if (touchesTokens) continue
    let change = 0
    for (const transfer of row.nativeTransfers ?? []) {
      if (transfer.toUserAccount === wallet) change += transfer.amount
      if (transfer.fromUserAccount === wallet) change -= transfer.amount
    }
    if (Math.abs(change) >= smallest) event(change > 0 ? 'receive' : 'send', change)
  }
  return events
}

// The one place that talks to Helius. The key never leaves this process.
async function parsedTransactions(wallet: string, before: string | undefined, timeoutMs: number): Promise<Parsed[]> {
  const url = new URL(`/v0/addresses/${wallet}/transactions`, 'https://api.helius.xyz')
  url.searchParams.set('api-key', config.heliusKey)
  url.searchParams.set('limit', '100')
  if (before) url.searchParams.set('before', before)
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(timeoutMs) })
  if (!response.ok) throw new Error(`Helius HTTP ${response.status}`)
  return response.json() as Promise<Parsed[]>
}

// Walks back through the wallet's transactions, newest first, until `since`
// (Unix seconds). Helius answers a page in a second or two, so a busy wallet
// stops at the page or time budget with its most recent activity. A failure
// part-way keeps what was read.
export async function readNative(
  wallet: string,
  since: number,
  { maxPages = 15, budgetMs = 5000, fetchPage = parsedTransactions } = {},
): Promise<{ events: WalletEvent[]; complete: boolean }> {
  const rows: Parsed[] = []
  let before: string | undefined
  let complete = false
  const deadline = Date.now() + budgetMs
  for (let page = 0; page < maxPages && Date.now() < deadline; page++) {
    let batch: Parsed[]
    try {
      // A slow page is cut off at the deadline so the record never waits on Helius.
      batch = await fetchPage(wallet, before, Math.max(1, deadline - Date.now()))
    } catch (error) {
      if (page === 0) throw error
      break
    }
    rows.push(...batch.filter((row) => row.timestamp >= since))
    const oldest = batch.at(-1)
    if (!oldest || oldest.timestamp < since) {
      complete = true
      break
    }
    before = oldest.signature
  }
  return { events: nativeEvents(rows, wallet), complete }
}
