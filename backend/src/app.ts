import { Hono, type Context } from 'hono'
import { compress } from 'hono/compress'
import { logger } from 'hono/logger'
import {
  skrName,
  walletParts,
  type AssetDetail,
  type Holdings,
  type LatestSwap,
  type Seeker,
  type WalletPart,
  type WalletPartName,
} from '../../shared/rewind-model'
import { isAddress } from './address'
import { readAsset } from './asset'
import { createCache } from './cache'
import { config } from './config'
import { readIcon } from './icons'
import { readHoldings } from './holdings'
import { maxQuotes, readQuotes } from './quotes'
import { readMood } from './mood'
import { rateLimit } from './rate-limit'
import { readSeeker, readSkrOwner } from './seeker'
import { readLatestSwap, readWalletPart } from './wallet'

const cached = createCache<WalletPart | AssetDetail | Holdings | LatestSwap | Seeker>(60_000, 192)

export const app = new Hono()

app.use(logger())
// A busy wallet's record is many megabytes of text that packs down well.
app.use(compress())

app.get('/health', (c) => c.json({ status: 'ready', coingecko: !!config.coingeckoKey, helius: !!config.heliusKey }))

// Everything under /api takes a Solana address and needs the CoinGecko key.
app.use('/api/:kind/:address', async (c, next) => {
  if (!isAddress(c.req.param('address'))) return c.json({ error: 'Unknown route' }, 404)
  if (!config.coingeckoKey) return c.json({ error: 'The API is missing its CoinGecko key' }, 503)
  await next()
})

// Requests a minute for each caller. Opening a wallet asks for four parts and
// is by far the dearest read. Icons are many, small and cached for a week.
const walletLimit = rateLimit(40)
const iconLimit = rateLimit(300)
const dataLimit = rateLimit(120)

// Answers from a short-lived cache. An upstream failure is a 502, never a crash.
// The key is what was asked for, not the URL, so stray query strings can't miss it.
const data =
  (name: string, read: (address: string) => Promise<WalletPart | AssetDetail | Holdings | LatestSwap | Seeker>) =>
  async (c: Context) => {
    const address = c.req.param('address') ?? ''
    try {
      return c.json(await cached(`${name}:${address}`, () => read(address)))
    } catch {
      return c.json({ error: 'CoinGecko data is temporarily unavailable' }, 502)
    }
  }

// One part of a wallet's record. The app asks for all of them at
// once and joins them as they arrive.
app.get('/api/wallet/:address', walletLimit, (c) => {
  const asked = c.req.query('part') as WalletPartName
  const part = walletParts.includes(asked) ? asked : 'recent'
  return data(`wallet:${part}`, (address) => readWalletPart(address, part))(c)
})

// The newest swap of a wallet someone is watching.
app.get('/api/latest/:address', dataLimit, data('latest', readLatestSwap))

// Seeker Genesis Token, .skr name and SKR stake. Needs the Helius key.
app.get('/api/seeker/:address', dataLimit, data('seeker', readSeeker))

// The wallet behind a .skr name. Needs the Helius key.
app.get('/api/name', dataLimit, async (c) => {
  const name = skrName(c.req.query('name') ?? '')
  if (!name) return c.json({ error: 'Ask for a .skr name' }, 400)
  if (!config.heliusKey) return c.json({ error: 'The API is missing its Helius key' }, 503)
  try {
    return c.json({ address: await readSkrOwner(name) })
  } catch {
    return c.json({ error: 'Names are temporarily unavailable' }, 502)
  }
})

// What the wallet holds now, with tokenized stocks marked.
app.get('/api/holdings/:address', dataLimit, data('holdings', readHoldings))

// Daily chart and pools for one asset.
app.get('/api/asset/:address', dataLimit, data('asset', readAsset))

// Token artwork, proxied so the app never needs CoinGecko's image hosts.
app.get('/api/icon/:address', iconLimit, async (c) => {
  try {
    const { type, body } = await readIcon(c.req.param('address'))
    return c.body(new Uint8Array(body), 200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=604800' })
  } catch {
    return c.json({ error: 'No token image' }, 404)
  }
})

// Live figures for the tokens the app is watching, read whenever alerts are checked.
// The market's fear and greed reading for each of the past 90 days.
app.get('/api/mood', dataLimit, async (c) => {
  try {
    return c.json(await readMood())
  } catch {
    return c.json({ error: 'CoinGecko data is temporarily unavailable' }, 502)
  }
})

app.get('/api/quotes', dataLimit, async (c) => {
  if (!config.coingeckoKey) return c.json({ error: 'The API is missing its CoinGecko key' }, 503)
  const mints = [...new Set((c.req.query('mints') ?? '').split(','))].filter(isAddress).sort()
  if (!mints.length || mints.length > maxQuotes)
    return c.json({ error: `Ask for 1 to ${maxQuotes} token addresses` }, 400)
  try {
    return c.json(await readQuotes(mints))
  } catch {
    return c.json({ error: 'CoinGecko data is temporarily unavailable' }, 502)
  }
})

app.notFound((c) => c.json({ error: 'Unknown route' }, 404))
app.onError((_, c) => c.json({ error: 'Something went wrong' }, 500))
