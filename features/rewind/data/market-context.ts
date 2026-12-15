import {
  closeOn,
  netMovements,
  percentChange,
  percentLabel,
  type Asset,
  type AssetDetail,
  type WalletEvent,
} from '@/shared/rewind-model'

const noun = { swap: 'swap', receive: 'transfer', send: 'transfer', stake: 'stake' }

export type Context = { asset: Asset; then: number; now?: number; change?: number; traded: boolean; value?: number }

// What each asset was priced at when the event happened, against its latest
// quote. A swap's own execution price is preferred over the day's close.
export function marketContext(event: WalletEvent, assets: Asset[], history: Map<string, AssetDetail | undefined>) {
  const rows: Context[] = []
  // Net amounts, so a routed swap values what was given and received.
  // The execution price still comes from the reported legs.
  for (const movement of netMovements(event)) {
    const asset = assets.find((item) => item.mint === movement.mint)
    if (!asset || rows.some((row) => row.asset.mint === asset.mint)) continue
    const traded = event.movements.find(
      (leg) => leg.mint === asset.mint && leg.referenceUsd !== undefined,
    )?.referenceUsd
    const then = traded ?? closeOn(history.get(asset.mint), event.time)
    if (then === undefined) continue
    const quantity = movement.amount === null ? NaN : Number(movement.amount)
    rows.push({
      asset,
      then,
      now: asset.priceUsd,
      change: percentChange(then, asset.priceUsd),
      traded: traded !== undefined,
      value: Number.isFinite(quantity) ? quantity * then : undefined,
    })
  }
  return rows
}

// One plain sentence for the move that matters. Stablecoins and flat prices say nothing.
export function contextLine(event: WalletEvent, rows: Context[]) {
  const [lead] = rows
    .filter((row) => row.change !== undefined && Math.abs(row.change) >= 0.5)
    .sort((a, b) => Math.abs(b.change!) - Math.abs(a.change!))
  if (!lead) return undefined
  return `${lead.asset.symbol} is ${lead.change! > 0 ? 'up' : 'down'} ${percentLabel(Math.abs(lead.change!)).slice(1)} since this ${noun[event.kind]}.`
}

export const contextMints = (event: WalletEvent) => [...new Set(event.movements.map((m) => m.mint))].slice(0, 4)
