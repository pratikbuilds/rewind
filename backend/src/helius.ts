import { plainNumber, tradeValue, twoWay, wrappedSol, type Movement, type WalletEvent } from '../../shared/rewind-model'
import { config } from './config'
import { smallestSol, smallestSolLeg } from './history'

const lamports = 1_000_000_000
const smallest = smallestSol * lamports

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
  accountData?: {
    account: string
    nativeBalanceChange: number
    tokenBalanceChanges?: {
      userAccount: string
      mint: string
      rawTokenAmount: { tokenAmount: string; decimals: number }
    }[]
  }[]
  instructions?: { programId: string; innerInstructions?: { programId: string }[] }[]
}

// Where Seeker owners stake SKR.
export const skrStaking = 'SKRskrmtL83pcL4YqLWt6iPefDqwXQWHSw9S9vz94BZ'

// Perps exchanges. Money sent to one is collateral, and money back is a withdrawal or a closed position.
const perps = new Map([
  ['phDEVv4w6BcfkLrLNeXr8HhhgQxnxziVGXpGPcaadMf', 'Phoenix Perps'],
  ['PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu', 'Jupiter Perps'],
])
const programs = (row: Parsed) =>
  (row.instructions ?? []).flatMap(({ programId, innerInstructions }) => [
    programId,
    ...(innerInstructions ?? []).map((inner) => inner.programId),
  ])

// Where a swap was made, for the ones CoinGecko has no venue for.
const apps = new Map([
  ['JUPITER', 'Jupiter'],
  ['RAYDIUM', 'Raydium'],
  ['ORCA', 'Orca'],
  ['METEORA', 'Meteora'],
  ['PUMP_FUN', 'Pump.fun'],
  ['PUMP_AMM', 'PumpSwap'],
])

// A raw token amount as an exact decimal string, without its sign.
function decimal(raw: bigint, decimals: number) {
  const digits = (raw < 0n ? -raw : raw).toString().padStart(decimals + 1, '0')
  const whole = digits.slice(0, digits.length - decimals)
  const part = digits.slice(digits.length - decimals).replace(/0+$/, '')
  return part ? `${whole}.${part}` : whole
}

// What one transaction changed for the wallet: each token, and SOL in lamports.
// SOL counts wrapped SOL, and leaves out the network fee and any rent parked in the
// wallet's own token accounts.
function balanceChanges(row: Parsed, wallet: string) {
  const tokens = new Map<string, { raw: bigint; decimals: number }>()
  let change = row.feePayer === wallet ? row.fee : 0
  for (const { account, nativeBalanceChange, tokenBalanceChanges } of row.accountData ?? []) {
    const own = (tokenBalanceChanges ?? []).filter(({ userAccount }) => userAccount === wallet)
    if (account === wallet || own.length) change += nativeBalanceChange
    for (const { mint, rawTokenAmount } of own) {
      if (mint === wrappedSol) continue
      const raw = (tokens.get(mint)?.raw ?? 0n) + BigInt(rawTokenAmount.tokenAmount)
      tokens.set(mint, { raw, decimals: rawTokenAmount.decimals })
    }
  }
  const movements = [...tokens]
    .filter(([, { raw }]) => raw !== 0n)
    .map(([mint, { raw, decimals }]): Movement => ({
      mint,
      amount: decimal(raw, decimals),
      direction: raw > 0n ? 'in' : 'out',
    }))
  return { movements, change }
}

const sol = (amount: number) => plainNumber(Math.abs(amount) / lamports)

// What each transaction did for one wallet. CoinGecko has no native SOL
// transfers or staking, so those come only from here. For tokens this has the exact
// amounts, which the app uses to settle CoinGecko's version of the same transaction.
export function nativeEvents(
  rows: Parsed[],
  wallet: string,
  solPrice: (seconds: number) => number | undefined = () => undefined,
): WalletEvent[] {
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
        movements: [{ mint: wrappedSol, amount: sol(change), direction: change > 0 ? 'in' : 'out' }],
      })

    if (row.source === 'STAKE_PROGRAM') {
      // The wallet's own balance change, without the network fee it paid.
      const balance = row.accountData?.find(({ account }) => account === wallet)?.nativeBalanceChange ?? 0
      const change = balance + (row.feePayer === wallet ? row.fee : 0)
      if (change <= -smallest) event('stake', change, 'Native staking')
      else if (change >= smallest) event('receive', change, 'Stake withdrawal')
      continue
    }

    const used = programs(row)
    const exchange = used.map((program) => perps.get(program)).find(Boolean)
    const skrStake = used.includes(skrStaking)
    const { movements: tokens, change: solChange } = balanceChanges(row, wallet)
    const solAmount = Math.abs(solChange) / lamports
    if (tokens.length) {
      const solLeg: Movement = {
        mint: wrappedSol,
        amount: sol(solChange),
        direction: solChange > 0 ? 'in' : 'out',
        referenceUsd: solPrice(row.timestamp),
      }
      // Next to a swap between tokens, or money on its way to a perps exchange, a little SOL is a tip or rent.
      const swapped = twoWay(tokens)
      const paidInSol =
        !swapped && !exchange && twoWay([...tokens, solLeg]) && row.type === 'SWAP' && Math.abs(solChange) >= smallest
      const counts = paidInSol || solAmount >= (swapped || exchange ? 0.01 : smallestSolLeg)
      const movements = counts ? [...tokens, solLeg] : tokens
      const swap = twoWay(movements) && (swapped || !exchange)
      const shown = swap ? movements : tokens
      events.push({
        id: `native:${row.signature}`,
        signature: row.signature,
        time: new Date(row.timestamp * 1000).toISOString(),
        kind: swap ? 'swap' : shown[0].direction === 'in' ? 'receive' : skrStake ? 'stake' : 'send',
        venue: exchange ?? (swap ? apps.get(row.source) : skrStake ? 'SKR staking' : undefined),
        movements: shown,
        tradeValueUsd: swap ? tradeValue(shown) : undefined,
      })
      continue
    }
    if (exchange) {
      if (solAmount >= smallestSolLeg) event(solChange > 0 ? 'receive' : 'send', solChange, exchange)
      continue
    }

    // SOL alone. Any plain transfer counts. Through another program, a small
    // change is account rent, and a larger one is money in or out.
    if (row.type !== 'TRANSFER' || row.source !== 'SYSTEM_PROGRAM') {
      if (solAmount >= 0.01) event(solChange > 0 ? 'receive' : 'send', solChange)
      continue
    }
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
  {
    maxPages = 15,
    budgetMs = 5000,
    fetchPage = parsedTransactions,
    solPrice = undefined as ((seconds: number) => number | undefined) | undefined,
  } = {},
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
  return { events: nativeEvents(rows, wallet, solPrice), complete }
}
