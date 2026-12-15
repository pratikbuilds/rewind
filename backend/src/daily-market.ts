import type { AssetDetail } from '../../shared/rewind-model'

export const coinIds = new Map([
  ['So11111111111111111111111111111111111111112', 'solana'],
  ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'usd-coin'],
])

export type DailyOHLC = [number, number, number, number, number]
export type DailyMarket = { prices: [number, number][]; total_volumes: [number, number][] }
const dayMs = 86_400_000

// Coin OHLC uses the close in milliseconds. The record and on-chain API
// index candles by the start of the UTC trading day in seconds.
export function normalizeDailyMarket(ohlc: DailyOHLC[], market?: DailyMarket) {
  const volumes = new Map(market?.total_volumes)
  const days = new Map<number, AssetDetail['candles'][number]>()
  for (const [end, open, high, low, close] of ohlc) {
    if (
      ![end, open, high, low, close].every(Number.isFinite) ||
      end % dayMs !== 0 ||
      low < 0 ||
      low > Math.min(open, close) ||
      high < Math.max(open, close)
    )
      continue
    const start = (end - dayMs) / 1000
    const volume = volumes.get(end)
    days.set(start, [
      start,
      open,
      high,
      low,
      close,
      volume != null && Number.isFinite(volume) && volume >= 0 ? volume : null,
    ])
  }
  const candles = [...days.values()].sort((a, b) => a[0] - b[0]).slice(-30)
  // A spot sample or a rolling volume taken partway through today must
  // never replace a finished day's candle. Preserve price-only availability
  // if the OHLC request failed.
  if (candles.length) return { candles, prices: undefined }
  const prices = new Map<string, [number, number]>()
  for (const [ms, price] of market?.prices ?? []) {
    if (Number.isFinite(ms) && Number.isFinite(price))
      prices.set(new Date(ms).toISOString().slice(0, 10), [Math.floor(ms / 1000), price])
  }
  return { candles, prices: [...prices.values()].slice(-30) }
}
