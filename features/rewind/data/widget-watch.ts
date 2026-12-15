import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  alertProgress,
  alertTitle,
  closestAlert,
  compactNumber,
  metricLabel,
  netMovements,
  shortAddress,
} from '@/shared/rewind-model'
import { loadAlerts, watchedMints } from './alerts'
import { apiUrl, getLatestSwap, getQuotes } from './api'
import type { SavedWallet } from './preferences'
import type { WidgetToken } from './widget'

// The widgets that look beyond the wallet on screen: the newest swap among
// watched wallets, and the alert nearest its target.
export interface WhaleSnapshot {
  // No watched wallets, or none that swapped in the past 30 days.
  empty?: 'wallets' | 'swaps'
  move?: {
    address: string
    event: string
    wallet: string
    time: string
    gave: WidgetToken & { amount: string }
    got: WidgetToken & { amount: string }
  }
  updatedAt: string
}
export interface AlertSnapshot {
  closest?: {
    mint: string
    token: WidgetToken
    // How far the figure still has to move, such as "4.2%". Unset once it is there.
    away?: string
    title: string
    now: string
    progress?: number
  }
  updatedAt: string
}

const keys = {
  watched: 'rewind:widget-watched',
  whale: 'rewind:widget-whale-v1',
  alert: 'rewind:widget-alert-v1',
}

async function saved<T>(key: string): Promise<T | null> {
  try {
    return JSON.parse((await AsyncStorage.getItem(key)) ?? 'null')
  } catch {
    return null
  }
}
export const savedWhale = () => saved<WhaleSnapshot>(keys.whale)
export const savedAlert = () => saved<AlertSnapshot>(keys.alert)

// Each wallet costs a request every half hour, so only the last few added are read.
const maxWatched = 5

// The screen says which wallets are only being watched, leaving out the connected one.
export const followWatched = (wallets: SavedWallet[]) =>
  AsyncStorage.setItem(
    keys.watched,
    JSON.stringify(wallets.slice(-maxWatched).map(({ address, name }) => ({ address, name }))),
  )

export async function readWhale(): Promise<WhaleSnapshot | null> {
  const wallets = (await saved<SavedWallet[]>(keys.watched)) ?? []
  const updatedAt = new Date().toISOString()
  let snapshot: WhaleSnapshot = { empty: 'wallets', updatedAt }
  if (wallets.length) {
    const results = await Promise.allSettled(
      wallets.map(async (wallet) => ({ wallet, latest: await getLatestSwap(wallet.address) })),
    )
    const read = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
    // Offline keeps the last swap, unless that wallet is no longer watched.
    if (!read.length) {
      const last = await savedWhale()
      return last?.move && wallets.some(({ address }) => address === last.move?.address) ? last : null
    }
    const moves = read.flatMap(({ wallet, latest }) => {
      const net = latest.event ? netMovements(latest.event) : []
      const gave = net.find(({ direction }) => direction === 'out')
      const got = net.find(({ direction }) => direction === 'in')
      if (!latest.event || !gave || !got) return []
      const side = ({ mint, amount }: typeof gave) => {
        const asset = latest.assets.find((item) => item.mint === mint)
        return {
          symbol: asset?.symbol ?? shortAddress(mint),
          icon: asset?.image ? apiUrl(asset.image) : undefined,
          amount: compactNumber(amount),
        }
      }
      return [
        {
          address: wallet.address,
          event: latest.event.id,
          wallet: wallet.name ?? shortAddress(wallet.address),
          time: latest.event.time,
          gave: side(gave),
          got: side(got),
        },
      ]
    })
    const [move] = moves.sort((a, b) => b.time.localeCompare(a.time))
    if (move) await Promise.all([move.gave, move.got].map(checkIcon))
    snapshot = move ? { move, updatedAt } : { empty: 'swaps', updatedAt }
  }
  await AsyncStorage.setItem(keys.whale, JSON.stringify(snapshot))
  return snapshot
}

export async function readAlert(): Promise<AlertSnapshot | null> {
  const alerts = await loadAlerts()
  const mints = watchedMints(alerts)
  const snapshot: AlertSnapshot = { updatedAt: new Date().toISOString() }
  if (mints.length) {
    const result = await getQuotes(mints).catch(() => null)
    if (!result) {
      const last = await savedAlert()
      return last?.closest && mints.includes(last.closest.mint) ? last : null
    }
    const closest = closestAlert(alerts, result.quotes)
    if (closest) {
      const { alert, value, percent } = closest
      const image = result.quotes.find(({ mint }) => mint === alert.mint)?.image ?? alert.image
      const token: WidgetToken = { symbol: alert.symbol, icon: image ? apiUrl(image) : undefined }
      await checkIcon(token)
      snapshot.closest = {
        mint: alert.mint,
        token,
        away: percent ? `${percent < 0.1 ? 'under 0.1' : percent.toFixed(percent < 100 ? 1 : 0)}%` : undefined,
        title: alertTitle(alert),
        now: metricLabel(alert.metric, value),
        progress: alertProgress(alert, value),
      }
    }
  }
  await AsyncStorage.setItem(keys.alert, JSON.stringify(snapshot))
  return snapshot
}

// Android draws a widget's pictures itself. One that fails to load is
// dropped here, so the widget shows a lettered tile instead of nothing.
export async function checkIcon(token: WidgetToken) {
  if (!token.icon) return
  const ok = await fetch(token.icon)
    .then((response) => response.ok)
    .catch(() => false)
  if (!ok) token.icon = undefined
}
