import snapshot from './market-snapshot.json'
import type { AssetDetail, WalletEvent, WalletRecord, Holdings } from '@/shared/rewind-model'

const [sol, jup, usdc] = snapshot.assets
export function exampleDetail(mint: string): AssetDetail | undefined {
  const detail = snapshot.details[mint as keyof typeof snapshot.details]
  if (!detail) return undefined
  return {
    ...detail,
    candleSource: 'candleSource' in detail && detail.candleSource === 'coin' ? 'coin' : 'pool',
    // Match the API: the most traded pools lead.
    pools: [...detail.pools].sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0)),
    candles: detail.candles.map(([time, open, high, low, close, volume]) => [time, open, high, low, close, volume]),
  }
}

const sample: WalletEvent[] = [
  {
    id: 'swap-12',
    time: '2026-12-12T14:15:00Z',
    kind: 'swap',
    venue: 'Jupiter',
    movements: [
      { mint: sol.mint, amount: '2.40', direction: 'out' },
      { mint: jup.mint, amount: '678', direction: 'in', referenceUsd: 0.202033 },
    ],
  },
  {
    id: 'received-11',
    time: '2026-12-11T08:15:00Z',
    kind: 'receive',
    movements: [{ mint: usdc.mint, amount: '125', direction: 'in' }],
  },
  {
    id: 'sample-swap-10',
    time: '2026-12-10T23:59:00Z',
    kind: 'swap',
    venue: 'Jupiter',
    movements: [
      { mint: usdc.mint, amount: '58', direction: 'out' },
      { mint: sol.mint, amount: '1', direction: 'in' },
    ],
  },
  {
    id: 'stake-09',
    time: '2026-12-09T18:20:00Z',
    kind: 'stake',
    venue: 'Marinade',
    movements: [{ mint: sol.mint, amount: '4', direction: 'out' }],
  },
  {
    id: 'sample-swap-08',
    time: '2026-12-08T23:59:00Z',
    kind: 'swap',
    venue: 'Jupiter',
    movements: [
      { mint: sol.mint, amount: '1', direction: 'out' },
      { mint: usdc.mint, amount: '59.69', direction: 'in' },
    ],
  },
  {
    id: 'sample-swap-06',
    time: '2026-12-06T23:59:00Z',
    kind: 'swap',
    venue: 'Jupiter',
    movements: [
      { mint: usdc.mint, amount: '61.17', direction: 'out' },
      { mint: sol.mint, amount: '1', direction: 'in' },
    ],
  },
  {
    id: 'first-jup',
    time: '2026-12-05T10:12:00Z',
    kind: 'swap',
    venue: 'Jupiter',
    movements: [
      { mint: usdc.mint, amount: '42', direction: 'out' },
      { mint: jup.mint, amount: '217', direction: 'in' },
    ],
  },
  {
    id: 'sample-swap-04',
    time: '2026-12-04T23:59:00Z',
    kind: 'swap',
    venue: 'Jupiter',
    movements: [
      { mint: sol.mint, amount: '2', direction: 'out' },
      { mint: usdc.mint, amount: '115.18', direction: 'in' },
    ],
  },
  {
    id: 'sol-03',
    time: '2026-12-03T07:30:00Z',
    kind: 'receive',
    movements: [{ mint: sol.mint, amount: '12', direction: 'in' }],
  },
  {
    id: 'sample-swap-01',
    time: '2026-12-01T23:59:00Z',
    kind: 'swap',
    venue: 'Jupiter',
    movements: [
      { mint: sol.mint, amount: '3', direction: 'out' },
      { mint: usdc.mint, amount: '217.23', direction: 'in' },
    ],
  },
  {
    id: 'jup-sale-01',
    time: '2026-12-01T15:20:00Z',
    kind: 'swap',
    venue: 'Jupiter',
    movements: [
      { mint: jup.mint, amount: '150', direction: 'out' },
      { mint: usdc.mint, amount: '35.86', direction: 'in' },
    ],
  },
  {
    id: 'sol-28',
    time: '2026-11-28T12:22:00Z',
    kind: 'send',
    movements: [{ mint: sol.mint, amount: '1.75', direction: 'out' }],
  },
  {
    id: 'swap-21',
    time: '2026-11-21T11:30:00Z',
    kind: 'swap',
    venue: 'Jupiter',
    movements: [
      { mint: sol.mint, amount: '1.2', direction: 'out' },
      { mint: usdc.mint, amount: '85', direction: 'in' },
    ],
  },
  {
    id: 'jup-buy-21',
    time: '2026-11-21T09:05:00Z',
    kind: 'swap',
    venue: 'Jupiter',
    movements: [
      { mint: usdc.mint, amount: '65.20', direction: 'out' },
      { mint: jup.mint, amount: '300', direction: 'in' },
    ],
  },
  {
    id: 'sol-19',
    time: '2026-10-19T12:22:00Z',
    kind: 'receive',
    movements: [{ mint: sol.mint, amount: '7.2', direction: 'in' }],
  },
]

// What the sample wallet is left holding after its sample activity.
export const exampleHoldings: Holdings = {
  observedAt: snapshot.observedAt,
  holdings: snapshot.assets
    .map((asset) => {
      const balance = sample
        .flatMap((event) => event.movements)
        .filter((movement) => movement.mint === asset.mint)
        .reduce((sum, { amount, direction }) => sum + (direction === 'in' ? 1 : -1) * Number(amount ?? 0), 0)
      const valueUsd = asset.priceUsd === undefined ? undefined : balance * asset.priceUsd
      return { ...asset, balance, valueUsd, stock: false }
    })
    .filter((holding) => holding.balance > 0),
}

export const exampleRecord: WalletRecord = {
  events: sample,
  assets: snapshot.assets,
  observedAt: snapshot.observedAt,
  coverage: 'A made-up wallet, with real prices from Dec 14.',
  partial: false,
}
