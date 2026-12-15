import { sellable, wrappedSol, type Holding, type Holdings } from '../../shared/rewind-model'
import { createCache } from './cache'
import { amount, coingecko, type Resource } from './coingecko'

interface Balance {
  address: string
  token_type: string
  name: string | null
  symbol: string | null
  coingecko_coin_id: string | null
  balance: string | null
  price_usd: string | null
  value_usd: string | null
  h24_price_change_percentage: string | null
  total_reserve_in_usd: string | null
}
interface WalletBalance {
  networks?: { last_updated_at?: string | null }[]
  balances: Balance[]
}

// CoinGecko keeps shares of companies and of funds, such as SPYx, apart.
const stockCategories = ['tokenized-stock', 'tokenized-exchange-traded-product-etps']

// Every coin ID in those categories. They change rarely.
const stockIds = createCache<Set<string>>(6 * 3_600_000, 1)
function readStockIds() {
  return stockIds('all', async () => {
    const ids = new Set<string>()
    await Promise.all(
      stockCategories.map(async (category) => {
        for (let page = 1; page <= 4; page++) {
          const coins = await coingecko<{ id: string }[]>('/coins/markets', {
            vs_currency: 'usd',
            category,
            per_page: '250',
            page: String(page),
          })
          for (const coin of coins) ids.add(coin.id)
          if (coins.length < 250) break
        }
      }),
    )
    return ids
  })
}

const cached = createCache<Holdings>(60_000, 64)

// What a wallet holds now, largest first, with tokenized stocks marked.
export function readHoldings(address: string) {
  return cached(address, async () => {
    const [wallet, stocks] = await Promise.all([
      coingecko<{ data: Resource<WalletBalance> }>(`/onchain/wallets/${address}/balances`, { networks: 'solana' }),
      readStockIds().catch(() => new Set<string>()),
    ])
    const { balances, networks } = wallet.data.attributes
    const byMint = new Map<string, Holding>()
    for (const row of balances) {
      const balance = amount(row.balance)
      if (!balance) continue
      // Native SOL and wrapped SOL are one asset everywhere else in Rewind.
      const mint = row.token_type === 'native' ? wrappedSol : row.address
      const valueUsd = amount(row.value_usd)
      const held = byMint.get(mint)
      if (held) {
        held.balance += balance
        held.valueUsd = held.valueUsd === undefined || valueUsd === undefined ? undefined : held.valueUsd + valueUsd
        continue
      }
      byMint.set(mint, {
        mint,
        symbol: row.symbol ?? mint.slice(0, 4),
        name: row.name ?? row.symbol ?? mint.slice(0, 4),
        image: `/api/icon/${mint}`,
        balance,
        priceUsd: amount(row.price_usd),
        valueUsd,
        change24hPercent: amount(row.h24_price_change_percentage),
        liquidityUsd: amount(row.total_reserve_in_usd),
        stock: !!row.coingecko_coin_id && stocks.has(row.coingecko_coin_id),
      })
    }
    const holdings = [...byMint.values()].sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1))
    return {
      // Without tokens nobody could sell, so a worthless one can't inflate the wallet.
      totalUsd: holdings.filter(sellable).reduce((sum, holding) => sum + (holding.valueUsd ?? 0), 0),
      observedAt: networks?.[0]?.last_updated_at ?? new Date().toISOString(),
      holdings,
    }
  })
}
