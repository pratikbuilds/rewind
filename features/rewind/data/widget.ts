import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  bestAndWorstSales,
  cents,
  gainLabel,
  gotAway,
  joinWalletParts,
  monthLabel,
  plural,
  salesOf,
  shortAddress,
  signedCents,
  tradeMemory,
  tradingMonth,
  utcMonth,
  type Asset,
  type DayResult,
  type Holdings,
  type Remembered,
  type Sale,
  type WalletRecord,
  sellable,
} from '@/shared/rewind-model'
import { apiUrl, getHoldings, getWalletPart } from './api'
import { labelName, recordSvg } from '../record/print'
import { exampleHoldings, exampleRecord } from './example'
import { checkIcon } from './widget-watch'

// What the home-screen widgets show. Android draws them with the app closed,
// so the last reading is kept on the device. All of them share one reading.
export interface WidgetToken {
  symbol: string
  // A full URL that answered when the reading was taken, or none.
  icon?: string
}
export interface WidgetSale {
  token: WidgetToken
  gain: string
  up: boolean
}
// A past trade, and how the token's price has moved since.
export interface WidgetMemory {
  id: string
  // The UTC day this swap was chosen for. It stays until the next one.
  day: number
  ago: string
  token: WidgetToken
  result: string
  up: boolean
}
export interface WidgetMonth {
  month: string
  name: string
  // Empty squares before the 1st, in a week that starts on Sunday.
  offset: number
  days: DayResult[]
}
export interface WidgetSnapshot {
  wallet: string
  total?: string
  // How the holdings moved over 24 hours, from each token's own change.
  change?: { text: string; up: boolean }
  // The largest holdings, with each one's share of the total.
  top: (WidgetToken & { share: string; value: string })[]
  best?: WidgetSale
  worst?: WidgetSale
  memory?: WidgetMemory
  away?: WidgetMemory
  // This month's grooves and label, to draw over the blank vinyl.
  vinyl: string
  who: string
  month: WidgetMonth
  updatedAt: string
  sample: boolean
}

const keys = { wallet: 'rewind:widget-wallet', pressing: 'rewind:widget-pressing', snapshot: 'rewind:widget-v7' }

// How the record's label is printed: a .skr name, and mint paper for a Genesis Token.
// `who` is how to speak of the wallet: "You", or its name.
type Label = { name?: string; genesis: boolean; who?: string }

// The screen says which record the widget follows: an address, or 'example'.
export const followWallet = (wallet: string, pressing: Label) =>
  AsyncStorage.multiSet([
    [keys.wallet, wallet],
    [keys.pressing, JSON.stringify(pressing)],
  ])

const label = (wallet: string | null) => (wallet === 'example' ? 'Example wallet' : shortAddress(wallet ?? ''))

const token = ({ symbol, image }: { symbol: string; image?: string }): WidgetToken => ({
  symbol,
  icon: image ? apiUrl(image) : undefined,
})

// The sample names CoinGecko's images directly. Widgets load every icon from the API.
const ownIcon = <T extends { mint: string }>(asset: T) => ({ ...asset, image: `/api/icon/${asset.mint}` })

const describeSale = (sale: Sale | undefined, assets: Asset[]): WidgetSale | undefined =>
  sale && {
    token: token(assets.find((asset) => asset.mint === sale.mint) ?? { symbol: shortAddress(sale.mint) }),
    gain: signedCents(sale.profitUsd),
    up: sale.profitUsd > 0,
  }

const today = () => Math.floor(Date.now() / 86_400_000)
// The swap already shown today, if the last reading was from today.
const shown = (last?: WidgetMemory) => (last?.day === today() ? last.id : undefined)

function remember(found: Remembered | undefined): WidgetMemory | undefined {
  if (!found) return undefined
  const { move, daysAgo } = found
  return {
    id: move.event.id,
    day: today(),
    ago: daysAgo === 1 ? 'yesterday' : `${plural(daysAgo, 'day')} ago`,
    token: token(move.asset),
    result: gainLabel(move.percent),
    up: move.percent > 0,
  }
}

async function printed(): Promise<Label> {
  try {
    return { genesis: false, ...JSON.parse((await AsyncStorage.getItem(keys.pressing)) ?? '{}') }
  } catch {
    return { genesis: false }
  }
}

// What the widgets about trades show, all from one record.
async function describeRecord(wallet: string, record: WalletRecord, asOf: string, last: WidgetSnapshot | null) {
  const { events, assets } = record
  const since = new Date(Date.parse(asOf) - 30 * 86_400_000).toISOString()
  const { best, worst } = bestAndWorstSales(salesOf(events).filter(({ event }) => event.time >= since))
  const seed = wallet === 'example' ? 'rewind-example' : wallet
  const pressing = await printed()
  return {
    best: describeSale(best, assets),
    worst: describeSale(worst, assets),
    memory: remember(tradeMemory(events, assets, asOf, today(), shown(last?.memory))),
    away: remember(gotAway(events, assets, asOf, today(), shown(last?.away))),
    month: describeMonth(record, asOf),
    who: pressing.who ?? 'This wallet',
    vinyl: recordSvg({
      seed,
      month: utcMonth(asOf),
      events,
      name: labelName(seed, pressing.name),
      genesis: pressing.genesis,
    }),
    updatedAt: asOf,
  }
}

function describeMonth({ events }: WalletRecord, asOf: string): WidgetMonth {
  const month = utcMonth(asOf)
  return {
    month,
    name: monthLabel(month),
    offset: new Date(month + '-01T00:00:00Z').getUTCDay(),
    days: tradingMonth(events, month, asOf),
  }
}

function describeHoldings(wallet: string, holdings: Holdings | null) {
  const held = holdings?.holdings.filter(sellable) ?? []
  const total = holdings?.totalUsd ?? held.reduce((sum, holding) => sum + (holding.valueUsd ?? 0), 0)
  // Yesterday's value of what is held now, for the tokens that report a change.
  let now = 0
  let before = 0
  for (const { valueUsd, change24hPercent } of held) {
    if (!valueUsd || change24hPercent === undefined || change24hPercent <= -100) continue
    now += valueUsd
    before += valueUsd / (1 + change24hPercent / 100)
  }
  const moved = before > 0 && total && now / total > 0.8 ? (now / before - 1) * 100 : undefined
  return {
    wallet: label(wallet),
    // Unknown stays unknown: no total is shown if holdings didn't load.
    total: holdings && total !== undefined ? cents(total) : undefined,
    change:
      moved === undefined
        ? undefined
        : { text: `${moved >= 0 ? '+' : '−'}${Math.abs(moved).toFixed(1)}% 24h`, up: moved >= 0 },
    top: total
      ? held
          .filter((holding) => (holding.valueUsd ?? 0) / total >= 0.01)
          .slice(0, 3)
          .map((holding) => ({
            ...token(holding),
            share: `${Math.round(((holding.valueUsd ?? 0) / total) * 100)}%`,
            value: cents(holding.valueUsd ?? 0),
          }))
      : [],
    sample: wallet === 'example',
  }
}

async function withIcons(snapshot: WidgetSnapshot): Promise<WidgetSnapshot> {
  const { best, worst, memory, away, top } = snapshot
  await Promise.all(
    [best?.token, worst?.token, memory?.token, away?.token, ...top].map((item) => item && checkIcon(item)),
  )
  return snapshot
}

export async function savedWidgetSnapshot(): Promise<WidgetSnapshot | null> {
  try {
    return JSON.parse((await AsyncStorage.getItem(keys.snapshot)) ?? 'null')
  } catch {
    return null
  }
}

// Several widgets are often due at once. They share one read of the same wallet.
let reading: { wallet: string; snapshot: Promise<WidgetSnapshot | null> } | undefined

export async function readWidgetSnapshot(): Promise<WidgetSnapshot | null> {
  const wallet = await AsyncStorage.getItem(keys.wallet)
  if (!wallet) return null
  if (reading?.wallet === wallet) return reading.snapshot
  const current = { wallet, snapshot: read(wallet) }
  reading = current
  try {
    return await current.snapshot
  } finally {
    if (reading === current) reading = undefined
  }
}

// The last reading if it is this wallet's and no older than a widget's own
// update, so the app can preview widgets without reading a busy wallet again.
export async function recentWidgetSnapshot(): Promise<WidgetSnapshot | null> {
  const [wallet, saved, { who }] = await Promise.all([
    AsyncStorage.getItem(keys.wallet),
    savedWidgetSnapshot(),
    printed(),
  ])
  const age = saved ? Date.now() - Date.parse(saved.updatedAt) : Infinity
  return saved?.wallet === label(wallet) && saved.who === who && (saved.sample || age < 1_800_000)
    ? saved
    : readWidgetSnapshot()
}

// Reads holdings and the past 90 days for the followed wallet. If the network
// is down, the widgets keep their last reading.
async function read(wallet: string): Promise<WidgetSnapshot | null> {
  const saved = await savedWidgetSnapshot()
  const last = saved?.wallet === label(wallet) ? saved : null
  try {
    let snapshot: WidgetSnapshot
    if (wallet === 'example') {
      // The sample is pinned to the day its prices were captured.
      snapshot = await withIcons({
        ...describeHoldings(wallet, { ...exampleHoldings, holdings: exampleHoldings.holdings.map(ownIcon) }),
        ...(await describeRecord(
          wallet,
          { ...exampleRecord, assets: exampleRecord.assets.map(ownIcon) },
          exampleRecord.observedAt,
          last,
        )),
      })
    } else {
      const { signal } = new AbortController()
      const [holdings, recent, older] = await Promise.all([
        getHoldings(wallet, signal).catch(() => null),
        getWalletPart(wallet, 'recent', signal),
        getWalletPart(wallet, 'older', signal).catch(() => undefined),
      ])
      const record = joinWalletParts({ recent, older }, [])!
      const now = new Date().toISOString()
      snapshot = await withIcons({
        ...describeHoldings(wallet, holdings),
        ...(await describeRecord(wallet, record, now, last)),
      })
    }
    // The wallet can change while a read is under way. Only the current one is kept.
    if ((await AsyncStorage.getItem(keys.wallet)) === wallet)
      await AsyncStorage.setItem(keys.snapshot, JSON.stringify(snapshot))
    return snapshot
  } catch {
    return last
  }
}
