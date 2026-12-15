import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Local development only: a private key file in the OS temp directory, used
// when backend/.env has no CoinGecko key yet. Deployments set the variable.
function developmentKey() {
  try {
    const descriptor = openSync(join(tmpdir(), 'rewind-coingecko.key'), constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const file = fstatSync(descriptor)
      const owned = file.isFile() && file.uid === process.getuid?.() && (file.mode & 0o077) === 0
      return owned ? readFileSync(descriptor, 'utf8').trim() : ''
    } finally {
      closeSync(descriptor)
    }
  } catch {
    return ''
  }
}

const env = (name: string) => process.env[name]?.trim() ?? ''

// Helius is configured with its RPC URL, which carries the key as `api-key`.
// A bare key is accepted too.
function heliusKey() {
  const value = env('HELIUS_RPC_URL') || env('HELIUS_API_KEY')
  if (!URL.canParse(value)) return value
  return new URL(value).searchParams.get('api-key') ?? ''
}

// Every setting the backend reads. Bun loads backend/.env automatically
// when the server is started from the backend folder.
export const config = {
  coingeckoKey: env('COINGECKO_PRO_API_KEY') || developmentKey(),
  // Optional. Adds native SOL transfers and staking, which CoinGecko does not index.
  heliusKey: heliusKey(),
  port: Number(env('PORT') || 8787),
  host: env('HOST') || '127.0.0.1',
  // Set when the server sits behind a host's proxy, so rate limits see the
  // real caller and not the proxy. `1` believes the last X-Forwarded-For entry.
  // A header name, such as `x-real-ip`, believes that header, for hosts that
  // overwrite it themselves. Never set it on a directly exposed server.
  trustProxy: env('TRUST_PROXY').toLowerCase(),
}
