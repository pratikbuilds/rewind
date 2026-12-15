import { coingecko, solana, type Resource, type Token } from './coingecko'
import { createCache } from './cache'

// Token artwork is served from this API so the app talks to one origin.
// Only CoinGecko's own image hosts are ever fetched.
const hosts = new Set(['coin-images.coingecko.com', 'assets.coingecko.com', 'assets.geckoterminal.com'])
const sources = new Map<string, string>()
const cached = createCache<{ type: string; body: Buffer }>(7 * 86_400_000, 512)

// Records where a token's image lives and returns the path the app should use.
export function rememberIcon(mint: string, source?: string | null) {
  try {
    const url = new URL(source ?? '')
    if (url.protocol !== 'https:' || !hosts.has(url.hostname) || url.pathname.endsWith('missing.png')) return
    // A row needs the small size. The original is about 250px.
    sources.set(mint, url.href.replace('/large/', '/small/'))
    return `/api/icon/${mint}`
  } catch {
    return undefined
  }
}

export function readIcon(mint: string) {
  return cached(mint, async () => {
    if (!sources.has(mint)) {
      const token = await coingecko<{ data: Resource<Token> }>(`${solana}/tokens/${mint}`)
      rememberIcon(mint, token.data.attributes.image_url)
    }
    const source = sources.get(mint)
    if (!source) throw new Error('No token image')
    const response = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(12_000) })
    const type = response.headers.get('content-type') ?? ''
    if (!response.ok || !type.startsWith('image/')) throw new Error('No token image')
    const body = Buffer.from(await response.arrayBuffer())
    if (body.length > 1_000_000) throw new Error('Token image is too large')
    return { type, body }
  })
}
