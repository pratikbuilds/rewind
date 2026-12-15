import type { AssetDetail } from '../../shared/rewind-model'
import { amount, coingecko, solana, type List } from './coingecko'
import { coinIds, normalizeDailyMarket, type DailyMarket, type DailyOHLC } from './daily-market'

interface Pool {
  address: string
  name: string
  reserve_in_usd: string | null
  volume_usd: { h24?: string | null }
}

// Thirty daily candles. SOL and USDC use CoinGecko's global coin feed by
// verified id. Every other mint uses its on-chain pool history.
async function readChart(mint: string): Promise<Pick<AssetDetail, 'candles' | 'prices' | 'candleSource'>> {
  const id = coinIds.get(mint)
  if (!id) {
    const chart = await coingecko<{ data: { attributes: { ohlcv_list: AssetDetail['candles'] } } }>(
      `${solana}/tokens/${mint}/ohlcv/day`,
      { limit: '30', currency: 'usd' },
    )
    return { candles: chart.data.attributes.ohlcv_list, candleSource: 'pool' }
  }
  const query = { vs_currency: 'usd', days: '30', interval: 'daily' }
  const [ohlc, market] = await Promise.all([
    coingecko<DailyOHLC[]>(`/coins/${id}/ohlc`, query).catch(() => []),
    coingecko<DailyMarket>(`/coins/${id}/market_chart`, { ...query, days: '31' }).catch(() => undefined),
  ])
  const result = normalizeDailyMarket(ohlc, market)
  if (!result.candles.length && !result.prices?.length) throw new Error('No daily market history')
  return { ...result, candleSource: 'coin' }
}

// An asset's market detail: its daily chart and the pools where it trades.
export async function readAsset(mint: string): Promise<AssetDetail> {
  const [chart, poolList] = await Promise.allSettled([
    readChart(mint),
    coingecko<List<Pool>>(`${solana}/tokens/${mint}/pools`, { include: 'dex', page: '1' }),
  ])
  if (chart.status === 'rejected' && poolList.status === 'rejected') throw chart.reason
  const pools = poolList.status === 'fulfilled' ? poolList.value : undefined
  const venues = new Map(
    pools?.included?.filter((item) => item.type === 'dex').map((item) => [item.id, item.attributes.name]),
  )
  return {
    ...(chart.status === 'fulfilled' ? chart.value : { candles: [] }),
    pools: (pools?.data ?? [])
      .map(({ attributes: pool, relationships }) => ({
        address: pool.address,
        name: pool.name,
        venue: venues.get(relationships?.dex?.data.id ?? ''),
        liquidityUsd: amount(pool.reserve_in_usd),
        volume24hUsd: amount(pool.volume_usd?.h24),
      }))
      // CoinGecko ranks by reported reserves, which thin pools can inflate.
      // Traded volume is the better guide to where the asset actually moves.
      .sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0)),
    observedAt: new Date().toISOString(),
  }
}
