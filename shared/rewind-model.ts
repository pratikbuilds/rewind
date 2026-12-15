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

// A price from a pool with almost nothing in it says little about what a token would sell for.
const thinPool = 1000

// Whether a holding could be sold for about what it says. Stocks trade off-chain too.
export const sellable = ({ liquidityUsd, stock }: Holding) =>
  stock || liquidityUsd === undefined || liquidityUsd >= thinPool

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
  const valued = holdings
    .filter((holding) => (holding.valueUsd ?? 0) > 0 && sellable(holding))
    .sort((a, b) => b.valueUsd! - a.valueUsd!)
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
  // True while only the latest moves are in, which is too little to add up.
  counting?: boolean
  // True when the wallet is too busy to read in full, so a quiet stretch may just be one that wasn't read.
  cut?: boolean
}

// A record is read in parts so there is something to show while the rest loads:
// the latest few hundred moves, the past 30 days, the 60 days before that, and
// native SOL from a second source.
export const walletParts = ['newest', 'recent', 'older', 'native'] as const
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

// The newest swap of a wallet, with the tokens in it. Read for wallets that are only being watched.
export interface LatestSwap {
  event?: WalletEvent
  assets: Asset[]
}

type Loaded = Partial<Record<WalletPartName, WalletPart>>

// One transaction that both sources have. Helius knows exactly what the wallet
// gave and got. CoinGecko knows the venue and what the tokens traded at.
function settled(indexed: WalletEvent, exact: WalletEvent): WalletEvent {
  const venue = indexed.venue ?? exact.venue
  const tokens = exact.movements.some(({ mint }) => mint !== wrappedSol)
  if (!tokens || (indexed.kind === 'swap' && exact.kind !== 'swap')) return { ...indexed, venue }
  const movements = exact.movements.map((movement) => ({
    ...movement,
    referenceUsd:
      indexed.movements.find((leg) => leg.mint === movement.mint && leg.referenceUsd !== undefined)?.referenceUsd ??
      movement.referenceUsd,
  }))
  return {
    ...indexed,
    kind: exact.kind,
    venue,
    movements,
    tradeValueUsd: exact.kind === 'swap' ? (tradeValue(movements) ?? indexed.tradeValueUsd) : undefined,
  }
}

// Collateral sent to a perps exchange leaves the wallet, and no source here
// says what became of it.
export const usesPerps = (events: WalletEvent[]) => events.some(({ venue }) => venue?.endsWith(' Perps'))

// Puts the parts that have arrived together. The newest part's figures win
// for an asset, and an event that two parts both carry is kept once.
export function joinWalletParts(parts: Loaded, waiting: WalletPartName[]): WalletRecord | undefined {
  const { older, native } = parts
  // The latest moves stand in for the month until it lands. If it can't be read, they aren't a record.
  const recent = parts.recent ?? (waiting.includes('recent') ? parts.newest : undefined)
  if (!recent) return undefined
  const assets = new Map<string, Asset>()
  for (const part of [native, older, recent])
    for (const asset of part?.assets ?? []) assets.set(asset.mint, { ...assets.get(asset.mint), ...asset })
  const events = new Map<string, WalletEvent>()
  const indexed = new Map<string, WalletEvent>()
  for (const event of [...recent.events, ...(older?.events ?? [])]) {
    events.set(event.id, event)
    if (event.signature) indexed.set(event.signature, event)
  }
  for (const event of native?.events ?? []) {
    const known = indexed.get(event.signature ?? '')
    // On its own, the second source adds SOL moves and swaps of tokens the
    // record can name. Any other token it alone has seen is usually spam.
    if (known) events.set(known.id, settled(known, event))
    else if (
      event.movements.every(({ mint }) => mint === wrappedSol) ||
      (event.kind === 'swap' && event.movements.every(({ mint }) => assets.has(mint)))
    )
      events.set(event.id, event)
  }

  const complete = recent.complete && (older?.complete ?? false)
  // The one place the app says how far back it goes.
  const coverage = [
    `Goes back ${older || waiting.includes('older') ? 90 : 30} days. Profit only counts tokens bought in that time.`,
    usesPerps([...events.values()]) ? 'Perps positions and their profit aren’t included.' : '',
    native && !native.available ? 'SOL transfers and staking aren’t included.' : '',
    waiting.length
      ? 'Still loading older moves.'
      : !complete || !native?.complete
        ? 'Some older moves might be missing.'
        : '',
  ]
  return {
    events: [...events.values()].sort((a, b) => b.time.localeCompare(a.time)),
    assets: [...assets.values()],
    observedAt: recent.observedAt,
    coverage: coverage.filter(Boolean).join(' '),
    partial: !waiting.length && !complete,
    counting: !parts.recent && !recent.complete,
    cut: !recent.complete,
  }
}

export const kinds: Record<ActivityKind, string> = {
  swap: 'Swap',
  receive: 'Received',
  send: 'Sent',
  stake: 'Staked',
}

export const thousands = (count: number) => count.toLocaleString('en-US')
export const plural = (count: number, word: string) => `${thousands(count)} ${word}${count === 1 ? '' : 's'}`
export const eventsWith = (events: WalletEvent[], mint: string) =>
  events.filter((event) => event.movements.some((movement) => movement.mint === mint))
export const utcMonth = (time: string) => time.slice(0, 7)
// A wallet's name on Solana Mobile, such as "toly.skr". Always in lower case.
export function skrName(text: string) {
  const name = text.trim().toLowerCase()
  return /^[^\s./]{1,60}\.skr$/.test(name) ? name : undefined
}

export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`
export const dateLabel = (time: string) =>
  new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const monthLabel = (month: string) =>
  new Date(month + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

const units = ['', 'K', 'M', 'B', 'T', 'Q']
const decimals = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// A number written out in full. JavaScript turns anything under a millionth
// into "1e-9", which nobody should have to read. Keeps every digit it is given.
export function plainNumber(value: number | string): string {
  const [, sign, whole, part = '', exponent] =
    /^([+-]?)(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.exec(String(value).trim()) ?? []
  if (whole === undefined || !(whole + part)) return String(value)
  const digits = whole + part
  const point = whole.length + Number(exponent ?? 0)
  const left =
    point > 0
      ? digits
          .slice(0, point)
          .padEnd(point, '0')
          .replace(/^0+(?=\d)/, '')
      : '0'
  const right = (point < 0 ? '0'.repeat(-point) + digits : digits.slice(point)).replace(/0+$/, '')
  return (sign === '-' ? '-' : '') + left + (right && '.' + right)
}

// Five or more zeros after the point become a count, as on CoinGecko: 0.0₈52 is
// 0.0000000052. The number stays short and no digit that matters is lost.
const subscript = (count: number) => [...String(count)].map((digit) => '₀₁₂₃₄₅₆₇₈₉'[Number(digit)]).join('')
const foldZeros = (number: string) =>
  number.replace(/^0\.(0{5,})/, (_, zeros: string) => `0.0${subscript(zeros.length)}`)

// Display only, and never longer than about a dozen characters, so it fits any
// row. Use plainNumber where every digit matters.
export function compactNumber(value: number | string | null | undefined, currency = false): string {
  if (value == null || (typeof value === 'string' && !value.trim())) return '—'
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  const prefix = (n < 0 ? '−' : '') + (currency ? '$' : '')
  const abs = Math.abs(n)
  if (abs > 0 && (abs < 1 || (abs < 10 && !Number.isInteger(abs * 100)))) {
    if (currency && Number.isInteger(Number((abs * 100).toPrecision(12)))) return prefix + money.format(abs)
    return prefix + foldZeros(plainNumber(abs.toPrecision(abs < 1e-5 ? 4 : 5)))
  }
  let scaled = abs
  let group = 0
  while (scaled >= 999.995 && group < units.length - 1) {
    scaled /= 1000
    group++
  }
  if (scaled >= 1000) return `${prefix}999${units[group]}+`
  return prefix + (currency && !group ? money : decimals).format(scaled) + units[group]
}

export function usd(value?: number) {
  return compactNumber(value, true)
}

// Dollar amounts of a holding or trade read as money, to the cent. Prices keep their precision.
export function usdValue(value?: number) {
  if (value === undefined) return usd(value)
  if (value !== 0 && Math.abs(value) < 0.005) return '<$0.01'
  return compactNumber(Math.round(value * 100) / 100, true)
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
export function netted(movements: Movement[]): Movement[] | undefined {
  const totals = new Map<string, { net: number; gross: number }>()
  for (const { mint, amount, direction } of movements) {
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
    net.push({ mint, amount: plainNumber(Math.abs(value).toPrecision(12)), direction: value > 0 ? 'in' : 'out' })
  }
  return net
}

// What was given comes first, then what was got.
export function netMovements(event: WalletEvent): Movement[] {
  if (event.kind !== 'swap') return event.movements
  const net = event.movements.length > 2 ? netted(event.movements) : undefined
  const sides = net
    ?.map((movement) => movement.direction)
    .sort()
    .join()
  const movements = net && sides === 'in,out' ? net : event.movements
  return [...movements].sort((a, b) => Number(a.direction === 'in') - Number(b.direction === 'in'))
}

// A swap that pays with, or pays out, more than one token: "BROK → SOL + USDC".
function manySided(event: WalletEvent, label: (movement: Movement) => string) {
  const net = netted(event.movements) ?? []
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

export const wrappedSol = 'So11111111111111111111111111111111111111112'
const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const dollars = new Set([usdc, 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'])
// What tokens are usually paid for with, rather than traded for their own sake.
const baseMints = new Set([wrappedSol, ...dollars])

// True when tokens went both ways, which is what makes a transaction a swap.
export const twoWay = (movements: Movement[]) =>
  movements.some(({ direction }) => direction === 'in') && movements.some(({ direction }) => direction === 'out')

// What one side of a swap was worth, when every token on it has a known price.
function sideValue(side: Movement[]) {
  const total = side.reduce(
    (sum, { mint, amount, referenceUsd }) =>
      sum + Number(amount ?? NaN) * (dollars.has(mint) ? 1 : (referenceUsd ?? NaN)),
    0,
  )
  return side.length && Number.isFinite(total) ? total : undefined
}

// What a swap was worth. The side paid in SOL or dollars says it best.
export function tradeValue(movements: Movement[]) {
  const sides = (['out', 'in'] as const).map((way) => movements.filter(({ direction }) => direction === way))
  const paid = sides.filter((side) => side.every(({ mint }) => baseMints.has(mint)))
  return [...paid, ...sides].map(sideValue).find((value) => value !== undefined)
}

// What one token of a swap traded at: what was really paid or received for it
// in SOL or dollars, or else the price CoinGecko reports. SOL goes by its market
// price, since a transaction can send some elsewhere while it swaps.
export function tradePrice(event: WalletEvent, net: Movement[], { mint, amount, direction }: Movement) {
  if (dollars.has(mint)) return 1
  const alone = net.filter((movement) => movement.direction === direction).length === 1
  const other = net.filter((movement) => movement.direction !== direction)
  const paid = alone && other.every((movement) => baseMints.has(movement.mint)) ? sideValue(other) : undefined
  const reported = event.movements.find((leg) => leg.mint === mint && leg.referenceUsd !== undefined)?.referenceUsd
  if (reported !== undefined && (paid === undefined || mint === wrappedSol)) return reported
  const price = (paid ?? (alone ? event.tradeValueUsd : undefined) ?? NaN) / Number(amount ?? NaN)
  return Number.isFinite(price) ? price : undefined
}

// The token a swap was about, and how its price has moved since. SOL and
// dollars are what people pay with, so they count only when nothing else was traded.
export interface TradeMove {
  event: WalletEvent
  asset: Asset
  side: 'bought' | 'sold'
  percent: number
  // What the traded amount was worth then, and what it is worth now.
  thenUsd: number
  nowUsd: number
}

// `thin` also counts tokens whose pools have all but emptied. A single trade
// leaves them out, because nobody could sell at that price.
export function moveSince(event: WalletEvent, assets: Asset[], thin = false): TradeMove | undefined {
  if (event.kind !== 'swap') return undefined
  const net = netMovements(event)
  const into = net.find((movement) => movement.direction === 'in')
  const out = net.find((movement) => movement.direction === 'out')
  if (net.length !== 2 || !into || !out) return undefined
  const subject =
    [into, out].find(({ mint }) => !baseMints.has(mint)) ?? [into, out].find(({ mint }) => mint === wrappedSol)
  const asset = subject && assets.find((item) => item.mint === subject.mint)
  if (!asset?.priceUsd) return undefined
  if (!thin && asset.liquidityUsd !== undefined && asset.liquidityUsd < thinPool) return undefined
  const quantity = Number(subject!.amount ?? NaN)
  const then = tradePrice(event, net, subject!)
  const percent = percentChange(then, asset.priceUsd)
  if (percent === undefined || !(quantity > 0)) return undefined
  return {
    event,
    asset,
    side: subject === into ? 'bought' : 'sold',
    percent,
    thenUsd: quantity * then!,
    nowUsd: quantity * asset.priceUsd,
  }
}

const earliest = (events: WalletEvent[]) =>
  events.reduce((first, { time }) => (time < first ? time : first), events[0].time)

// A sale whose buy price is known from earlier swaps on the record.
export interface Sale {
  event: WalletEvent
  mint: string
  costUsd: number
  receivedUsd: number
  profitUsd: number
}

// Every such sale, oldest first. Average cost: a sale is matched against what
// the earlier buys cost. Tokens held from before the record, or received by
// transfer, have no known cost, so that part of a sale is not counted.
// Spending SOL on a token is not a sale of SOL.
export function salesOf(events: WalletEvent[]): Sale[] {
  const held = new Map<string, { quantity: number; cost: number }>()
  const sales: Sale[] = []
  const swaps = events.filter((event) => event.kind === 'swap').sort((a, b) => a.time.localeCompare(b.time))
  for (const event of swaps) {
    const net = netMovements(event)
    const solTrade = net.every(({ mint }) => baseMints.has(mint))
    for (const movement of net) {
      const { mint, direction } = movement
      if (dollars.has(mint) || (mint === wrappedSol && !solTrade)) continue
      const quantity = Number(movement.amount ?? NaN)
      const price = tradePrice(event, net, movement)
      if (!(quantity > 0) || price === undefined) continue
      const lot = held.get(mint) ?? { quantity: 0, cost: 0 }
      held.set(mint, lot)
      if (direction === 'in') {
        lot.quantity += quantity
        lot.cost += quantity * price
        continue
      }
      const matched = Math.min(quantity, lot.quantity)
      if (!(matched > 0)) continue
      const costUsd = (lot.cost / lot.quantity) * matched
      const receivedUsd = matched * price
      sales.push({ event, mint, costUsd, receivedUsd, profitUsd: receivedUsd - costUsd })
      lot.quantity -= matched
      lot.cost -= costUsd
    }
  }
  return sales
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
    const net = netMovements(event)
    for (const movement of net) {
      if (!gone.has(movement.mint)) continue
      const value = Number(movement.amount ?? NaN) * (tradePrice(event, net, movement) ?? NaN)
      if (!Number.isFinite(value)) continue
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
  const sides = new Map<string, { buys: number; then: number; now: number; value: number }>()
  for (const event of events) {
    const move = moveSince(event, assets, true)
    const day = mood[event.time.slice(0, 10)]
    // A buy is a swap into anything other than SOL or a dollar.
    if (move?.side !== 'bought' || !day || baseMints.has(move.asset.mint)) continue
    const side = sides.get(day.label) ?? { buys: 0, then: 0, now: 0, value: 0 }
    side.buys++
    side.then += move.thenUsd
    side.now += move.nowUsd
    side.value += day.value
    sides.set(day.label, side)
  }
  const read = [...sides]
    .filter(([, side]) => side.buys >= 3 && side.then > 0)
    .sort(([, a], [, b]) => a.value / a.buys - b.value / b.buys)
    .map(([label, side]): MoodSide => ({
      label: label.replaceAll('_', ' '),
      buys: side.buys,
      percent: (side.now / side.then - 1) * 100,
    }))
  // One kind of day alone says nothing about the difference.
  return read.length >= 2 ? { fearful: read[0], calm: read.at(-1)! } : undefined
}

// Whole UTC days since 1970, so two times can be told apart by day.
const dayNumber = (time: string) => Math.floor(Date.parse(time) / 86_400_000)
const anniversaries = [7, 30, 60, 90]

export interface Remembered {
  move: TradeMove
  daysAgo: number
}

// Both daily picks hold on to the swap already chosen today (`keep`), since
// moving prices change which swaps qualify.
function pick(
  events: WalletEvent[],
  assets: Asset[],
  asOf: string,
  keep: string | undefined,
  choose: (past: Remembered[]) => Remembered | undefined,
) {
  const look = (event: WalletEvent): Remembered[] => {
    const move = moveSince(event, assets)
    return move ? [{ move, daysAgo: dayNumber(asOf) - dayNumber(event.time) }] : []
  }
  const kept = events.find((event) => event.id === keep)
  return (kept && look(kept)[0]) ?? choose(events.flatMap(look).filter(({ daysAgo }) => daysAgo >= 1))
}

// One past buy worth remembering today. A buy made exactly a week or some
// months ago comes first. Otherwise the record's buys take turns, one a day.
export const tradeMemory = (events: WalletEvent[], assets: Asset[], asOf: string, turn: number, keep?: string) =>
  pick(events, assets, asOf, keep, (past) => {
    const buys = past.filter(
      ({ move }) => move.side === 'bought' && Math.max(move.thenUsd, move.nowUsd) >= 1 && Math.abs(move.percent) >= 0.5,
    )
    const size = ({ move }: Remembered) => Math.abs(move.nowUsd - move.thenUsd)
    const [special] = buys.filter(({ daysAgo }) => anniversaries.includes(daysAgo)).sort((a, b) => size(b) - size(a))
    return special ?? buys.sort((a, b) => a.move.event.time.localeCompare(b.move.event.time))[turn % buys.length]
  })

// A token that kept climbing after it was sold and was never bought back. The
// five that climbed most, by dollars, take turns, one a day.
export const gotAway = (events: WalletEvent[], assets: Asset[], asOf: string, turn: number, keep?: string) =>
  pick(events, assets, asOf, keep, (past) => {
    const lastBuy = new Map<string, string>()
    for (const event of events)
      if (event.kind === 'swap')
        for (const { mint, direction } of netMovements(event))
          if (direction === 'in' && event.time > (lastBuy.get(mint) ?? '')) lastBuy.set(mint, event.time)
    const missed = ({ move }: Remembered) => move.nowUsd - move.thenUsd
    const largest = new Map<string, Remembered>()
    for (const item of past) {
      const { asset, event, side, percent } = item.move
      if (side !== 'sold' || percent < 5 || missed(item) < 1 || event.time < (lastBuy.get(asset.mint) ?? '')) continue
      const other = largest.get(asset.mint)
      if (!other || missed(item) > missed(other)) largest.set(asset.mint, item)
    }
    const top = [...largest.values()].sort((a, b) => missed(b) - missed(a)).slice(0, 5)
    return top[turn % top.length]
  })

// How a day's sales went. `even` covers days with swaps but no sale whose
// buy price is known.
export type DayResult = 'profit' | 'loss' | 'even' | 'quiet' | 'later'

// Every day of one month (YYYY-MM), by the profit or loss on what was sold that day.
export function tradingMonth(events: WalletEvent[], month: string, today: string): DayResult[] {
  const days = new Map<string, number>()
  for (const { kind, time } of events) if (kind === 'swap' && utcMonth(time) === month) days.set(time.slice(0, 10), 0)
  for (const { event, profitUsd } of salesOf(events)) {
    const day = event.time.slice(0, 10)
    const total = days.get(day)
    if (total !== undefined) days.set(day, total + profitUsd)
  }
  const length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()
  return Array.from({ length }, (_, i) => {
    const day = `${month}-${String(i + 1).padStart(2, '0')}`
    const total = days.get(day)
    if (total === undefined) return day > today.slice(0, 10) ? 'later' : 'quiet'
    return Math.abs(total) < 0.01 ? 'even' : total > 0 ? 'profit' : 'loss'
  })
}

// The sales that made and lost the most. Under a dollar is too small to name.
export function bestAndWorstSales(sales: Sale[]) {
  const sorted = [...sales].sort((a, b) => b.profitUsd - a.profitUsd)
  const best = sorted[0]
  const worst = sorted.at(-1)
  return {
    best: best && best.profitUsd >= 1 ? best : undefined,
    worst: worst && worst.profitUsd <= -1 ? worst : undefined,
  }
}

// What sales made or lost, as a sentence. `who` is "You" only for the person's own wallet.
export const madeOrLost = (who: string, profit: number) =>
  Math.abs(profit) < 0.01 ? `${who} broke even` : `${who} ${profit > 0 ? 'made' : 'lost'} ${cents(Math.abs(profit))}`

// A dollar amount with its direction: "+$42.10" or "−$3.00".
export const signedCents = (value: number) =>
  value !== 0 && Math.abs(value) < 0.005 ? '<$0.01' : (value > 0 ? '+' : value < 0 ? '−' : '') + cents(Math.abs(value))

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
    const net = netMovements(event)
    const movement = net.find((item) => item.mint === mint)
    const quantity = Number(movement?.amount ?? NaN)
    // The swap's own price when it is known, and that day's close otherwise.
    const price = (movement && tradePrice(event, net, movement)) ?? closeOn(closes, event.time)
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

// How big a move is, for a sentence that already says which way it went.
export function percentSize(change: number) {
  const abs = Math.abs(change)
  return (abs >= 10_000 ? compactNumber(abs).replace('+', '') : abs.toFixed(abs >= 100 ? 0 : 1)) + '%'
}

export function percentLabel(change: number) {
  const size = percentSize(change)
  // A move that rounds away has no direction.
  return (size === '0.0%' ? '' : change > 0 ? '+' : '−') + size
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

// The waiting alert nearest its target, and how far the figure still has to move, in percent.
export function closestAlert(alerts: Alert[], quotes: Quote[]) {
  const byMint = new Map(quotes.map((quote) => [quote.mint, quote]))
  const [closest] = alerts
    .flatMap((alert) => {
      const value = metricValue(byMint.get(alert.mint), alert.metric)
      if (alert.firedAt || alert.past || !value) return []
      return { alert, value, percent: alertCrossed(alert, value) ? 0 : Math.abs(alert.target / value - 1) * 100 }
    })
    .sort((a, b) => a.percent - b.percent)
  return closest
}

// How far a waiting alert still has to travel, as a share of the whole trip from where it was set.
export function alertProgress(alert: Alert, value?: number) {
  if (value === undefined || alert.from === undefined || alert.from === alert.target) return undefined
  return Math.min(1, Math.max(0, (value - alert.from) / (alert.target - alert.from)))
}

// Rewind never moves funds. A swap is handed to Jupiter, which the wallet signs for.
// A price that fell is a chance to buy. Anything else is a reason to sell.
export function swapUrl(mint: string, buy = false) {
  const other = mint === usdc ? wrappedSol : usdc
  const [sell, bought] = buy ? [other, mint] : [mint, other]
  return `https://jup.ag/swap?sell=${sell}&buy=${bought}`
}
