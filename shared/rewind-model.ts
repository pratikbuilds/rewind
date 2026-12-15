export type ActivityKind = 'swap' | 'receive' | 'send' | 'stake'

export interface Movement {
  mint: string
  amount: string | null
  direction: 'in' | 'out'
  referenceUsd?: number
}

export interface WalletEvent {
  id: string
  time: string
  kind: ActivityKind
  venue?: string
  movements: Movement[]
  tradeValueUsd?: number
  signature?: string
}

export interface Asset {
  mint: string
  name: string
  symbol: string
  image?: string
  priceUsd?: number
  volume24hUsd?: number
  liquidityUsd?: number
  marketCapUsd?: number
  fdvUsd?: number
  realizedPnlUsd?: number
  unrealizedPnlUsd?: number
}

// What marks a wallet as a Seeker owner's. A field is missing when it could not be read.
export interface Seeker {
  // Mint of each Seeker Genesis Token the wallet holds. Empty means it holds none.
  genesisTokens?: string[]
  domain?: string
  stake?: { skr: number; rewardsSkr: number; guardians: number }
  skrPriceUsd?: number
}

// One token a wallet holds now.
export interface Holding {
  mint: string
  symbol: string
  name: string
  image?: string
  balance: number
  priceUsd?: number
  valueUsd?: number
  change24hPercent?: number
  liquidityUsd?: number
  stock: boolean
}

export interface Holdings {
  totalUsd?: number
  observedAt: string
  holdings: Holding[]
}

export interface Slice {
  key: string
  label: string
  valueUsd: number
  share: number
  holding?: Holding
}

// The breakdown names the largest holdings and folds the rest into "Other",
// so the chart never needs more colours than a reader can tell apart.
export function holdingSlices(holdings: Holding[], limit = 5): Slice[] {
  const valued = holdings.filter((holding) => (holding.valueUsd ?? 0) > 0).sort((a, b) => b.valueUsd! - a.valueUsd!)
  const total = valued.reduce((sum, holding) => sum + holding.valueUsd!, 0)
  if (!total) return []
  // A slice under 1% is too thin to see or tap.
  const named = valued.slice(0, limit).filter((holding) => holding.valueUsd! / total >= 0.01)
  const slices: Slice[] = named.map((holding) => ({
    key: holding.mint,
    label: holding.symbol,
    valueUsd: holding.valueUsd!,
    share: holding.valueUsd! / total,
    holding,
  }))
  const rest = total - slices.reduce((sum, slice) => sum + slice.valueUsd, 0)
  const others = valued.length - named.length
  if (others > 0 && rest > 0)
    slices.push({
      key: 'other',
      label: `${others} other${others === 1 ? '' : 's'}`,
      valueUsd: rest,
      share: rest / total,
    })
  return slices
}

export interface AssetDetail {
  prices?: [number, number][]
  candles: [number, number, number, number, number, number | null][]
  candleSource?: 'coin' | 'pool'
  pools: { address: string; name: string; venue?: string; liquidityUsd?: number; volume24hUsd?: number }[]
  observedAt?: string
}

export interface WalletRecord {
  events: WalletEvent[]
  assets: Asset[]
  observedAt: string
  coverage: string
  partial: boolean
}

// A record is read in parts so the newest month can show while the rest loads:
// the past 30 days, the 60 days before that, and native SOL from a second source.
export const walletParts = ['recent', 'older', 'native'] as const
export type WalletPartName = (typeof walletParts)[number]
export interface WalletPart {
  events: WalletEvent[]
  assets: Asset[]
  observedAt: string
  // False when a page budget ran out or a later request failed.
  complete: boolean
  // False when the source for this part is not configured.
  available: boolean
}

type Loaded = Partial<Record<WalletPartName, WalletPart>>

// Puts the parts that have arrived together. The newest part's figures win
// for an asset, and an event that two parts both carry is kept once.
export function joinWalletParts(parts: Loaded, waiting: WalletPartName[]): WalletRecord | undefined {
  const { recent, older, native } = parts
  if (!recent) return undefined
  const assets = new Map<string, Asset>()
  for (const part of [native, older, recent])
    for (const asset of part?.assets ?? []) assets.set(asset.mint, { ...assets.get(asset.mint), ...asset })
  const events = new Map<string, WalletEvent>()
  const indexed = new Set<string>()
  for (const event of [...recent.events, ...(older?.events ?? [])]) {
    events.set(event.id, event)
    if (event.signature) indexed.add(event.signature)
  }
  // CoinGecko's version of a transaction wins when both sources have it.
  for (const event of native?.events ?? []) if (!indexed.has(event.signature ?? '')) events.set(event.id, event)

  const complete = recent.complete && (older?.complete ?? false)
  const days = older ? 90 : 30
  const sol = !native?.available
    ? waiting.includes('native')
      ? ''
      : ' Native SOL transfers and staking are not included.'
    : native.complete
      ? ' SOL transfers and native staking are included.'
      : ' The most recent SOL transfers and native staking are included.'
  const loading = waiting.length ? ' More is still loading.' : ''
  return {
    events: [...events.values()].sort((a, b) => b.time.localeCompare(a.time)),
    assets: [...assets.values()],
    observedAt: recent.observedAt,
    coverage: `${complete || !older ? 'Past' : 'Up to'} ${days} days of swaps and token transfers.${sol}${loading}`,
    partial: !waiting.length && !complete,
  }
}

export const kinds: Record<ActivityKind, string> = {
  swap: 'Swap',
  receive: 'Received',
  send: 'Sent',
  stake: 'Staked',
}

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`
export const eventsWith = (events: WalletEvent[], mint: string) =>
  events.filter((event) => event.movements.some((movement) => movement.mint === mint))
export const utcMonth = (time: string) => time.slice(0, 7)
export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`
export const dateLabel = (time: string) =>
  new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const monthLabel = (month: string) =>
  new Date(month + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

const units = ['', 'K', 'M', 'B', 'T', 'Q']
const decimals = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const small = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 5 })

// Display only. Keep API decimal strings intact for transaction inspection.
export function compactNumber(value: number | string | null | undefined, currency = false): string {
  if (value == null || (typeof value === 'string' && !value.trim())) return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  const prefix = (n < 0 ? '−' : '') + (currency ? '$' : '')
  const abs = Math.abs(n)
  if (abs > 0 && (abs < 1 || (abs < 10 && !Number.isInteger(abs * 100)))) {
    if (abs < 1e-8) return prefix + abs.toExponential(2)
    return prefix + small.format(abs)
  }
  let scaled = abs
  let group = 0
  while (scaled >= 999.995 && group < units.length - 1) {
    scaled /= 1000
    group++
  }
  if (scaled >= 1000) return prefix + abs.toExponential(2)
  return prefix + (currency && !group ? money : decimals).format(scaled) + units[group]
}

export function usd(value?: number) {
  return compactNumber(value, true)
}

// Dollar amounts of a holding or trade read as money, to the cent. Prices keep their precision.
export function usdValue(value?: number) {
  return value !== undefined && Math.abs(value) >= 0.995
    ? compactNumber(Math.round(value * 100) / 100, true)
    : usd(value)
}

// A dollar amount for a sentence: always to the cent, however small.
export function cents(value: number) {
  const size = Math.abs(value)
  return size > 0 && size < 0.005
    ? 'under $0.01'
    : size < 1
      ? `${value < 0 ? '−' : ''}$${size.toFixed(2)}`
      : usdValue(value)
}

// A gain past tenfold reads better as a multiple than as a percentage.
export function gainLabel(percent: number) {
  return percent >= 900 ? `${compactNumber(Math.round(percent / 100 + 1))}×` : percentLabel(percent)
}

// A routed swap reports every hop. What the wallet gave and got is the sum
// per token, with the tokens that only passed through cancelling out.
function netted(event: WalletEvent): Movement[] | undefined {
  const totals = new Map<string, { net: number; gross: number }>()
  for (const { mint, amount, direction } of event.movements) {
    const value = amount === null ? NaN : Number(amount)
    if (!Number.isFinite(value)) return undefined
    const total = totals.get(mint) ?? { net: 0, gross: 0 }
    total.net += direction === 'in' ? value : -value
    total.gross += value
    totals.set(mint, total)
  }
  const net: Movement[] = []
  for (const [mint, { net: value, gross }] of totals) {
    // Hops rarely cancel exactly. Under a hundredth of what passed through is slippage, not a trade.
    if (Math.abs(value) <= gross * 0.01) continue
    net.push({ mint, amount: String(Number(Math.abs(value).toPrecision(12))), direction: value > 0 ? 'in' : 'out' })
  }
  return net
}

export function netMovements(event: WalletEvent): Movement[] {
  if (event.kind !== 'swap' || event.movements.length <= 2) return event.movements
  const net = netted(event)
  const sides = net
    ?.map((movement) => movement.direction)
    .sort()
    .join()
  return net && sides === 'in,out' ? net.sort((a) => (a.direction === 'out' ? -1 : 1)) : event.movements
}

// A swap that pays with, or pays out, more than one token: "BROK → SOL + USDC".
function manySided(event: WalletEvent, label: (movement: Movement) => string) {
  const net = netted(event) ?? []
  const side = (direction: Movement['direction']) =>
    net
      .filter((movement) => movement.direction === direction)
      .map(label)
      .join(' + ')
  const gave = side('out')
  const got = side('in')
  return gave && got && net.length <= 4 ? `${gave} → ${got}` : 'Multi-step swap'
}

export function movementLabel(movement: Movement, assets: Asset[]) {
  const symbol = assets.find((asset) => asset.mint === movement.mint)?.symbol ?? shortAddress(movement.mint)
  return movement.amount === null ? symbol : `${compactNumber(movement.amount)} ${symbol}`
}

export function eventAmount(event: WalletEvent, assets: Asset[]) {
  const movements = netMovements(event)
  if (event.kind === 'swap' && movements.length > 2)
    return manySided(event, (movement) => movementLabel(movement, assets))
  return movements.map((movement) => movementLabel(movement, assets)).join(event.kind === 'swap' ? ' → ' : ' + ')
}

export function eventHeading(event: WalletEvent, assets: Asset[]) {
  const symbol = (mint: string) => assets.find((asset) => asset.mint === mint)?.symbol ?? shortAddress(mint)
  const movements = netMovements(event)
  const incoming = movements.find((movement) => movement.direction === 'in')
  const outgoing = movements.find((movement) => movement.direction === 'out')
  if (event.kind === 'swap' && movements.length > 2) return manySided(event, (movement) => symbol(movement.mint))
  if (event.kind === 'swap' && incoming && outgoing) {
    return `${symbol(outgoing.mint)} → ${symbol(incoming.mint)}`
  }
  const movement = incoming ?? outgoing
  return movement ? `${kinds[event.kind]} ${symbol(movement.mint)}` : kinds[event.kind]
}

// A month can hold hundreds of events. A replay tells at most a dozen: the
// largest reported trade of each active day, spread evenly across the month.
export function replayHighlights(events: WalletEvent[], limit = 12) {
  const chronological = [...events].sort((a, b) => a.time.localeCompare(b.time))
  if (chronological.length <= limit) return chronological
  const days = new Map<string, WalletEvent>()
  for (const event of chronological) {
    const day = event.time.slice(0, 10)
    const best = days.get(day)
    if (!best || (event.tradeValueUsd ?? 0) > (best.tradeValueUsd ?? 0)) days.set(day, event)
  }
  const picks = [...days.values()]
  if (picks.length <= limit) return picks
  return Array.from({ length: limit }, (_, i) => picks[Math.round((i * (picks.length - 1)) / (limit - 1))])
}

// The completed daily candle covering an event, matched by UTC day. Returns
// nothing when the loaded market history does not reach that day.
export function closeOn(detail: Pick<AssetDetail, 'candles' | 'prices'> | undefined, time: string) {
  const day = time.slice(0, 10)
  const on = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10) === day
  const candle = detail?.candles.find(([start]) => on(start))
  if (candle && Number.isFinite(candle[4])) return candle[4]
  return detail?.prices?.find(([sampled]) => on(sampled))?.[1]
}

// How a swap turned out, with nothing but today's prices: what was received
// is worth this much now, and what was given up would be worth that much.
export interface SwapOutcome {
  event: WalletEvent
  gave: Asset
  got: Asset
  // Today's value of what was given up, had it been kept.
  keptUsd: number
  // Today's value of what was received.
  nowUsd: number
  gainUsd: number
  percent: number
}

// A price from a pool with almost nothing in it says little about what a token would sell for.
const thinPool = 1000

// `thin` also values tokens whose pools have all but emptied. A single call
// leaves them out, because nobody could sell at that price; a tally of the
// whole record keeps them, because that is where the losses are.
export function swapOutcome(event: WalletEvent, assets: Asset[], thin = false): SwapOutcome | undefined {
  if (event.kind !== 'swap') return undefined
  const net = netMovements(event)
  const out = net.find((movement) => movement.direction === 'out')
  const into = net.find((movement) => movement.direction === 'in')
  if (net.length !== 2 || !out || !into) return undefined
  const priced = (movement: Movement) => {
    const asset = assets.find((item) => item.mint === movement.mint)
    const quantity = Number(movement.amount ?? NaN)
    if (!asset?.priceUsd || !Number.isFinite(quantity)) return undefined
    if (!thin && asset.liquidityUsd !== undefined && asset.liquidityUsd < thinPool) return undefined
    return { asset, usd: quantity * asset.priceUsd }
  }
  const gave = priced(out)
  const got = priced(into)
  if (!gave || !got || !(gave.usd > 0)) return undefined
  return {
    event,
    gave: gave.asset,
    got: got.asset,
    keptUsd: gave.usd,
    nowUsd: got.usd,
    gainUsd: got.usd - gave.usd,
    percent: (got.usd / gave.usd - 1) * 100,
  }
}

// The swap that aged best and the one that aged worst, by dollars. Swaps too
// small to matter, or that have barely moved, are left out.
const earliest = (events: WalletEvent[]) =>
  events.reduce((first, { time }) => (time < first ? time : first), events[0].time)

// What the record's swaps did to the wallet, at today's prices: what every
// swap received minus what it gave up. Chains cancel out (A to B, then B to
// C, counts as A to C), so the total is today's value of where the swaps
// ended against today's value of never having swapped at all.
export interface Hindsight {
  gainUsd: number
  swaps: number
  skipped: number
  since: string
}
export function againstDoingNothing(events: WalletEvent[], assets: Asset[]): Hindsight | undefined {
  const prices = new Map(assets.map((asset) => [asset.mint, asset.priceUsd]))
  const counted: WalletEvent[] = []
  let gainUsd = 0
  let skipped = 0
  for (const event of events) {
    if (event.kind !== 'swap') continue
    // Net each token first, so one that only passed through a route needs no price.
    const totals = new Map<string, { net: number; gross: number }>()
    let known = true
    for (const { mint, amount, direction } of event.movements) {
      const quantity = Number(amount ?? NaN)
      if (!Number.isFinite(quantity)) known = false
      const total = totals.get(mint) ?? { net: 0, gross: 0 }
      total.net += direction === 'in' ? quantity : -quantity
      total.gross += quantity
      totals.set(mint, total)
    }
    let delta = 0
    for (const [mint, { net, gross }] of totals) {
      const price = prices.get(mint)
      if (price) delta += net * price
      else if (Math.abs(net) > gross * 0.01) known = false
    }
    if (!known) skipped++
    else {
      gainUsd += delta
      counted.push(event)
    }
  }
  if (counted.length < 5) return undefined
  return { gainUsd, swaps: counted.length, skipped, since: earliest(counted) }
}

// Of the tokens bought on this record, how many have all but lost their pools.
export interface Graveyard {
  bought: number
  dead: Asset[]
  unknown: number
  putInUsd?: number
  tookOutUsd?: number
  since: string
}
const baseMints = new Set([
  'So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
])
export function graveyard(events: WalletEvent[], assets: Asset[]): Graveyard | undefined {
  const swaps = events.filter((event) => event.kind === 'swap')
  const bought = new Set<string>()
  for (const event of swaps)
    for (const movement of netMovements(event))
      if (movement.direction === 'in' && !baseMints.has(movement.mint)) bought.add(movement.mint)
  if (bought.size < 5) return undefined
  const known = assets.filter((asset) => bought.has(asset.mint))
  const dead = known.filter((asset) => asset.liquidityUsd !== undefined && asset.liquidityUsd < thinPool)
  const gone = new Set(dead.map((asset) => asset.mint))
  // Dollars in and out of the dead tokens, at the prices the swaps traded at.
  let putIn = 0
  let tookOut = 0
  let priced = false
  for (const event of swaps) {
    for (const movement of netMovements(event)) {
      if (!gone.has(movement.mint)) continue
      const price = event.movements.find(
        (leg) => leg.mint === movement.mint && leg.referenceUsd !== undefined,
      )?.referenceUsd
      const value = price === undefined ? event.tradeValueUsd : Number(movement.amount ?? NaN) * price
      if (value === undefined || !Number.isFinite(value)) continue
      priced = true
      if (movement.direction === 'in') putIn += value
      else tookOut += value
    }
  }
  return {
    bought: bought.size,
    dead,
    unknown: bought.size - known.filter((asset) => asset.liquidityUsd !== undefined).length,
    putInUsd: priced ? putIn : undefined,
    tookOutUsd: priced ? tookOut : undefined,
    since: earliest(swaps),
  }
}

// The market's fear and greed reading for each UTC day.
export type Mood = Record<string, { value: number; label: string }>
export interface MoodSide {
  label: string
  buys: number
  percent: number
}
// How buys have aged by the market's mood on the day. A record of 90 days
// often sits in one kind of market, so this compares the most fearful and the
// least fearful kind of day the wallet bought on, whatever those were.
export function moodCalls(events: WalletEvent[], assets: Asset[], mood: Mood) {
  const sides = new Map<string, { buys: number; kept: number; now: number; value: number }>()
  for (const event of events) {
    const outcome = swapOutcome(event, assets, true)
    const day = mood[event.time.slice(0, 10)]
    // A buy is a swap into anything other than SOL or a dollar.
    if (!outcome || !day || baseMints.has(outcome.got.mint)) continue
    const side = sides.get(day.label) ?? { buys: 0, kept: 0, now: 0, value: 0 }
    side.buys++
    side.kept += outcome.keptUsd
    side.now += outcome.nowUsd
    side.value += day.value
    sides.set(day.label, side)
  }
  const read = [...sides]
    .filter(([, side]) => side.buys >= 3 && side.kept > 0)
    .sort(([, a], [, b]) => a.value / a.buys - b.value / b.buys)
    .map(([label, side]): MoodSide => ({
      label: label.replaceAll('_', ' '),
      buys: side.buys,
      percent: (side.now / side.kept - 1) * 100,
    }))
  // One kind of day alone says nothing about the difference.
  return read.length >= 2 ? { fearful: read[0], calm: read.at(-1)! } : undefined
}

export function bestAndWorstCalls(events: WalletEvent[], assets: Asset[]) {
  const outcomes = events
    .flatMap((event) => swapOutcome(event, assets) ?? [])
    .filter((outcome) => Math.max(outcome.keptUsd, outcome.nowUsd) >= 1 && Math.abs(outcome.percent) >= 0.5)
    .sort((a, b) => b.gainUsd - a.gainUsd)
  const best = outcomes[0]
  const worst = outcomes.at(-1)
  return {
    best: best && best.gainUsd > 0 ? best : undefined,
    worst: worst && worst.gainUsd < 0 ? worst : undefined,
  }
}

// Profit and loss for one asset, worked out from the swaps on the record at
// the prices they happened at. Average cost: each sale is matched against
// what the earlier buys on the record cost. Tokens held from before the
// record, or received by transfer, have no known cost and are not counted.
export interface TradePnl {
  realizedUsd?: number
  unrealizedUsd?: number
  averageBuyUsd?: number
  // How much of the asset the counted buys still leave in hand.
  held: number
}

export function tradePnl(
  events: WalletEvent[],
  mint: string,
  priceNow?: number,
  closes?: Pick<AssetDetail, 'candles' | 'prices'>,
): TradePnl | undefined {
  let held = 0
  let cost = 0
  let realized: number | undefined
  const swaps = events.filter((event) => event.kind === 'swap').sort((a, b) => a.time.localeCompare(b.time))
  for (const event of swaps) {
    const movement = netMovements(event).find((item) => item.mint === mint)
    const quantity = Number(movement?.amount ?? NaN)
    // The swap's own price when CoinGecko reports it, and that day's close otherwise.
    const price =
      event.movements.find((leg) => leg.mint === mint && leg.referenceUsd !== undefined)?.referenceUsd ??
      closeOn(closes, event.time)
    if (!movement || !(quantity > 0) || price === undefined) continue
    if (movement.direction === 'in') {
      held += quantity
      cost += quantity * price
      continue
    }
    const matched = Math.min(quantity, held)
    if (!(matched > 0)) continue
    const average = cost / held
    realized = (realized ?? 0) + matched * (price - average)
    held -= matched
    cost -= matched * average
  }
  // What rounding leaves behind after selling everything is not a holding.
  const holding = held > 0 && cost > 0 && (priceNow === undefined || held * priceNow >= 0.01)
  if (realized === undefined && !holding) return undefined
  return {
    realizedUsd: realized,
    unrealizedUsd: holding && priceNow !== undefined ? held * priceNow - cost : undefined,
    averageBuyUsd: holding ? cost / held : undefined,
    held: holding ? held : 0,
  }
}

export function percentChange(then?: number, now?: number) {
  if (!then || now === undefined || !Number.isFinite(then) || !Number.isFinite(now)) return undefined
  return (now / then - 1) * 100
}

export function percentLabel(change: number) {
  const size = Math.abs(change).toFixed(Math.abs(change) >= 100 ? 0 : 1)
  // A move that rounds away has no direction.
  return (Number(size) === 0 ? '' : change > 0 ? '+' : '−') + size + '%'
}

export function timeLabel(time: string) {
  return `${dateLabel(time)}, ${time.slice(0, 4)} · ${time.slice(11, 16)} UTC`
}

// Every term must match somewhere in the event, so “jupiter dec” narrows
// rather than widens. Filler words from natural phrasing are ignored.
const filler = new Set(['my', 'on', 'the', 'in', 'a', 'of', 'to', 'for', 'with'])
export function matchesSearch(haystack: (string | undefined)[], query: string) {
  const text = haystack.filter(Boolean).join(' ').toLowerCase()
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term && !filler.has(term))
  return terms.every((term) => text.includes(term))
}

// Live figures for one token, read whenever alerts are checked.
export interface Quote {
  mint: string
  name?: string
  symbol?: string
  image?: string
  priceUsd?: number
  change24h?: number
  liquidityUsd?: number
  holders?: number
  // Share of supply held by the ten largest holders, in percent.
  top10Percent?: number
  largestHolders?: { address: string; label?: string; percent: number }[]
}

export interface Quotes {
  quotes: Quote[]
  observedAt: string
}

export type AlertMetric = 'price' | 'liquidity' | 'holders' | 'top10'

// One thing to watch on one token. It fires once, then waits to be set again.
export interface Alert {
  id: string
  mint: string
  symbol: string
  name: string
  image?: string
  metric: AlertMetric
  direction: 'above' | 'below'
  target: number
  // The figure when the alert was set, so progress towards the target can be shown.
  from?: number
  // Why this level matters, such as “Your Dec 3 swap price”.
  reason?: string
  createdAt: string
  firedAt?: string
  firedValue?: number
  // Set again while the figure was already past the target. It has to come
  // back to the near side before crossing counts.
  past?: boolean
}

export const alertMetrics: Record<AlertMetric, string> = {
  price: 'Price',
  liquidity: 'Liquidity',
  holders: 'Holders',
  top10: 'Top 10 share',
}

export function metricValue(quote: Quote | undefined, metric: AlertMetric) {
  if (!quote) return undefined
  return { price: quote.priceUsd, liquidity: quote.liquidityUsd, holders: quote.holders, top10: quote.top10Percent }[
    metric
  ]
}

export function metricLabel(metric: AlertMetric, value?: number) {
  if (value === undefined) return '—'
  if (metric === 'holders') return compactNumber(Math.round(value))
  if (metric === 'top10') return `${Number(value.toFixed(1))}%`
  return usd(value)
}

// “SOL above $61.20”, or with a verb, “SOL is above $61.20”.
export function alertTitle(alert: Pick<Alert, 'symbol' | 'metric' | 'direction' | 'target'>, verb = '') {
  const subject = {
    price: alert.symbol,
    liquidity: `${alert.symbol} liquidity`,
    holders: `${alert.symbol} holders`,
    top10: `Top 10 ${alert.symbol} holders`,
  }[alert.metric]
  const plural = alert.metric === 'holders' || alert.metric === 'top10'
  const said = verb === 'is' && plural ? (alert.metric === 'top10' ? 'hold' : 'are') : verb
  return [subject, said, alert.direction, metricLabel(alert.metric, alert.target)].filter(Boolean).join(' ')
}

export const alertCrossed = (alert: Alert, value: number) =>
  alert.direction === 'above' ? value >= alert.target : value <= alert.target

// Marks every waiting alert whose figure has crossed its target. Returns the
// updated list, the alerts that fired on this pass, and whether anything changed.
export function settleAlerts(alerts: Alert[], quotes: Quote[], now: string) {
  const byMint = new Map(quotes.map((quote) => [quote.mint, quote]))
  const fired: Alert[] = []
  let changed = false
  const next = alerts.map((alert) => {
    const value = metricValue(byMint.get(alert.mint), alert.metric)
    if (alert.firedAt || value === undefined) return alert
    const crossed = alertCrossed(alert, value)
    if (alert.past ? crossed : !crossed) return alert
    changed = true
    if (alert.past) return { ...alert, past: undefined, from: value }
    const done = { ...alert, firedAt: now, firedValue: value }
    fired.push(done)
    return done
  })
  return { alerts: next, fired, changed }
}

// How far a waiting alert still has to travel, as a share of the whole trip from where it was set.
export function alertProgress(alert: Alert, value?: number) {
  if (value === undefined || alert.from === undefined || alert.from === alert.target) return undefined
  return Math.min(1, Math.max(0, (value - alert.from) / (alert.target - alert.from)))
}

const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const wrappedSol = 'So11111111111111111111111111111111111111112'

// Rewind never moves funds. A swap is handed to Jupiter, which the wallet signs for.
// A price that fell is a chance to buy. Anything else is a reason to sell.
export function swapUrl(mint: string, buy = false) {
  const other = mint === usdc ? wrappedSol : usdc
  const [sell, bought] = buy ? [other, mint] : [mint, other]
  return `https://jup.ag/swap?sell=${sell}&buy=${bought}`
}
