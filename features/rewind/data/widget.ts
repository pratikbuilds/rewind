import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  bestAndWorstCalls,
  cents,
  shortAddress,
  type Asset,
  type Holdings,
  type SwapOutcome,
  type WalletEvent,
} from '@/shared/rewind-model'
import { apiUrl, getHoldings, getWalletPart } from './api'
import { exampleHoldings, exampleRecord } from './example'

// What the home-screen widget shows. Android draws it with the app closed,
// so the last reading is kept on the device.
export interface WidgetToken {
  symbol: string
  // A full URL that answered when the reading was taken, or none.
  icon?: string
}
export interface WidgetCall {
  gave: WidgetToken
  got: WidgetToken
  gain: string
  up: boolean
}
export interface WidgetSnapshot {
  wallet: string
  total?: string
  // How the holdings moved over 24 hours, from each token's own change.
  change?: { text: string; up: boolean }
  // The largest holdings, with each one's share of the total.
  top: (WidgetToken & { share: string; value: string })[]
  best?: WidgetCall
  worst?: WidgetCall
  sample: boolean
}

const keys = { wallet: 'rewind:widget-wallet', snapshot: 'rewind:widget-v3' }

// The screen says which record the widget follows: an address, or 'example'.
export const followWallet = (wallet: string | null) =>
  wallet ? AsyncStorage.setItem(keys.wallet, wallet) : AsyncStorage.removeItem(keys.wallet)

const token = ({ symbol, image }: { symbol: string; image?: string }): WidgetToken => ({
  symbol,
  icon: image ? apiUrl(image) : undefined,
})

const call = (outcome: SwapOutcome | undefined): WidgetCall | undefined =>
  outcome && {
    gave: token(outcome.gave),
    got: token(outcome.got),
    gain: (outcome.gainUsd > 0 ? '+' : '−') + cents(Math.abs(outcome.gainUsd)),
    up: outcome.gainUsd > 0,
  }

function describe(wallet: string, holdings: Holdings | null, events: WalletEvent[], assets: Asset[]): WidgetSnapshot {
  const held = holdings?.holdings ?? []
  const total = holdings?.totalUsd ?? holdings?.holdings.reduce((sum, holding) => sum + (holding.valueUsd ?? 0), 0)
  // Yesterday's value of what is held now, for the tokens that report a change.
  let now = 0
  let before = 0
  for (const { valueUsd, change24hPercent } of held) {
    if (!valueUsd || change24hPercent === undefined || change24hPercent <= -100) continue
    now += valueUsd
    before += valueUsd / (1 + change24hPercent / 100)
  }
  const moved = before > 0 && total && now / total > 0.8 ? (now / before - 1) * 100 : undefined
  const { best, worst } = bestAndWorstCalls(events, assets)
  return {
    wallet: wallet === 'example' ? 'Example wallet' : shortAddress(wallet),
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
    best: call(best),
    worst: call(worst),
    sample: wallet === 'example',
  }
}

// Android draws a widget's pictures itself. One that fails to load is
// dropped here, so the widget shows a lettered tile instead of nothing.
async function withIcons(snapshot: WidgetSnapshot): Promise<WidgetSnapshot> {
  const tokens = [snapshot.best?.gave, snapshot.best?.got, snapshot.worst?.gave, snapshot.worst?.got, ...snapshot.top]
  await Promise.all(
    tokens.map(async (item) => {
      if (!item?.icon) return
      const ok = await fetch(item.icon)
        .then((response) => response.ok)
        .catch(() => false)
      if (!ok) item.icon = undefined
    }),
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

// Reads holdings and the past 30 days for the followed wallet. If the network
// is down, the widget keeps its last reading.
export async function readWidgetSnapshot(): Promise<WidgetSnapshot | null> {
  const wallet = await AsyncStorage.getItem(keys.wallet)
  if (!wallet) return null
  try {
    let snapshot: WidgetSnapshot
    if (wallet === 'example') {
      snapshot = describe(wallet, exampleHoldings, exampleRecord.events, exampleRecord.assets)
    } else {
      const { signal } = new AbortController()
      const [holdings, recent] = await Promise.all([
        getHoldings(wallet, signal).catch(() => null),
        getWalletPart(wallet, 'recent', signal),
      ])
      snapshot = await withIcons(describe(wallet, holdings, recent.events, recent.assets))
    }
    await AsyncStorage.setItem(keys.snapshot, JSON.stringify(snapshot))
    return snapshot
  } catch {
    const last = await savedWidgetSnapshot()
    return last?.wallet === shortAddress(wallet) ? last : null
  }
}
