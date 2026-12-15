import type { Quote, Quotes } from '../../shared/rewind-model'
import { createCache } from './cache'
import { amount, coingecko, solana, type List, type Resource, type Token } from './coingecko'
import { coinIds } from './daily-market'
import { rememberIcon } from './icons'

type Prices = Record<string, string | null>
interface SimpleOnchain {
  data: { attributes: { token_prices?: Prices; h24_price_change_percentage?: Prices; total_reserve_in_usd?: Prices } }
}
type SimpleCoins = Record<string, { usd?: number; usd_24h_change?: number }>
interface Info {
  holders?: { count?: number | null; distribution_percentage?: { top_10?: string | null } } | null
}
interface TopHolders {
  holders?: { address: string; label?: string | null; percentage?: string | null }[]
}

export const maxQuotes = 30

// Holder figures move slowly and cost two requests per token, so they are kept for ten minutes.
const holdersCache = createCache<Pick<Quote, 'holders' | 'top10Percent' | 'largestHolders'>>(600_000, 256)
function readHolders(mint: string) {
  return holdersCache(mint, async () => {
    const token = `${solana}/tokens/${mint}`
    const [info, top] = await Promise.all([
      coingecko<{ data: Resource<Info> }>(`${token}/info`),
      coingecko<{ data: Resource<TopHolders> }>(`${token}/top_holders`, { holders: '10' }).catch(() => null),
    ])
    const holders = info.data.attributes.holders
    return {
      holders: holders?.count ?? undefined,
      top10Percent: amount(holders?.distribution_percentage?.top_10),
      largestHolders: (top?.data.attributes.holders ?? []).slice(0, 3).flatMap((holder) => {
        const percent = amount(holder.percentage)
        return percent === undefined ? [] : [{ address: holder.address, label: holder.label ?? undefined, percent }]
      }),
    }
  }).catch(() => ({}))
}

// Live price, liquidity and holder figures for up to thirty tokens. Each
// source is allowed to fail on its own: a quote carries whatever was read.
async function read(mints: string[]): Promise<Quotes> {
  const listed = mints.flatMap((mint) => coinIds.get(mint) ?? [])
  const [tokens, onchain, coins, holders] = await Promise.all([
    coingecko<List<Token>>(`${solana}/tokens/multi/${mints.join(',')}`).catch(() => null),
    coingecko<SimpleOnchain>(`/onchain/simple/networks/solana/token_price/${mints.join(',')}`, {
      include_24hr_price_change: 'true',
      include_total_reserve_in_usd: 'true',
    }).catch(() => null),
    // SOL and USDC have a market-wide price, which is steadier than any one pool's.
    listed.length
      ? coingecko<SimpleCoins>('/simple/price', {
          ids: listed.join(','),
          vs_currencies: 'usd',
          include_24hr_change: 'true',
        }).catch(() => null)
      : null,
    Promise.all(mints.map(readHolders)),
  ])
  if (!tokens && !onchain && !coins) throw new Error('No quotes')
  const described = new Map(tokens?.data.map(({ attributes }) => [attributes.address, attributes]))
  const simple = onchain?.data.attributes
  const number = (value?: number) => (value !== undefined && Number.isFinite(value) ? value : undefined)
  return {
    quotes: mints.map((mint, i) => {
      const token = described.get(mint)
      const coin = coins?.[coinIds.get(mint) ?? '']
      return {
        mint,
        name: token?.name,
        symbol: token?.symbol,
        image: rememberIcon(mint, token?.image_url),
        priceUsd: number(coin?.usd) ?? amount(simple?.token_prices?.[mint]) ?? amount(token?.price_usd),
        change24h: number(coin?.usd_24h_change) ?? amount(simple?.h24_price_change_percentage?.[mint]),
        liquidityUsd: amount(simple?.total_reserve_in_usd?.[mint]) ?? amount(token?.total_reserve_in_usd),
        ...holders[i],
      }
    }),
    observedAt: new Date().toISOString(),
  }
}

const cached = createCache<Quotes>(30_000, 128)
export const readQuotes = (mints: string[]) => cached(mints.join(), () => read(mints))
