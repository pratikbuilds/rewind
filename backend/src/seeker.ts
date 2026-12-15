import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import { getPrimarySkrDomain, getSkrDomains, resolveSkrDomain } from '@solana-mobile/skr-domain'
import { address, createSolanaRpc, getAddressDecoder } from '@solana/kit'
import type { Seeker } from '../../shared/rewind-model'
import { createCache } from './cache'
import { amount, coingecko } from './coingecko'
import { config } from './config'
import { skrStaking } from './helius'

// Addresses from Solana Mobile's SKR documentation.
export const skrMint = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'
const stakeConfig = '4HQy82s9CHTv1GsYKnANHMiHfhcqesYkK6sB3RDSYyqw'

// The staking program publishes no interface. These offsets were read from
// live accounts and checked against stake transactions: a wallet's stake
// account holds its shares and the average share price it staked at, and the
// config holds today's share price. Shares times price is the SKR staked.
const stakeAccountSize = 169
const ownerAt = 41
const poolAt = 73
const sharesAt = 105
const entryPriceAt = 121
const sharePriceAt = 137
const priceScale = 1e9
const skrUnit = 1e6

const url = () => `https://mainnet.helius-rpc.com/?api-key=${config.heliusKey}`
const rpc = () => createSolanaRpc(url())

async function call<T>(method: string, params: unknown[]): Promise<T> {
  const response = await fetch(url(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(12_000),
  })
  const body = (await response.json()) as { result?: T; error?: unknown }
  if (!response.ok || body.error || body.result === undefined) throw new Error('Solana RPC failed')
  return body.result
}

type Account = { data: [string, string] }
const bytes = (account: Account) => Buffer.from(account.data[0], 'base64')
const u128 = (data: Buffer, at: number) => Number(data.readBigUInt64LE(at) + (data.readBigUInt64LE(at + 8) << 64n))

async function readStake(wallet: string): Promise<Seeker['stake']> {
  const [accounts, configAccount] = await Promise.all([
    call<{ account: Account }[]>('getProgramAccounts', [
      skrStaking,
      { encoding: 'base64', filters: [{ dataSize: stakeAccountSize }, { memcmp: { offset: ownerAt, bytes: wallet } }] },
    ]),
    call<{ value: Account | null }>('getAccountInfo', [stakeConfig, { encoding: 'base64' }]),
  ])
  if (!configAccount.value) throw new Error('No stake config')
  const sharePrice = Number(bytes(configAccount.value).readBigUInt64LE(sharePriceAt)) / priceScale
  let staked = 0
  let rewards = 0
  const guardians = new Set<string>()
  for (const { account } of accounts) {
    const data = bytes(account)
    const shares = u128(data, sharesAt) / skrUnit
    if (!shares) continue
    const entryPrice = u128(data, entryPriceAt) / priceScale
    staked += shares * sharePrice
    // What the stake has grown by since it went in.
    if (entryPrice > 0 && entryPrice <= sharePrice) rewards += shares * (sharePrice - entryPrice)
    guardians.add(getAddressDecoder().decode(data.subarray(poolAt, poolAt + 32)))
  }
  return { skr: staked, rewardsSkr: rewards, guardians: guardians.size }
}

const priceCache = createCache<number | undefined>(60_000, 1)
const readSkrPrice = () =>
  priceCache('skr', async () => {
    const result = await coingecko<{ data: { attributes: { token_prices?: Record<string, string | null> } } }>(
      `/onchain/simple/networks/solana/token_price/${skrMint}`,
    )
    return amount(result.data.attributes.token_prices?.[skrMint])
  })

const cached = createCache<Seeker>(300_000, 256)
const owners = createCache<string | null>(60_000, 512)

// The wallet a .skr name belongs to, or null when nobody has the name.
export const readSkrOwner = (name: string) =>
  owners(name, async () => {
    const found = await resolveSkrDomain(rpc(), name, { abortSignal: AbortSignal.timeout(12_000) })
    return found ? String(found.owner) : null
  })

// What marks a wallet as a Seeker owner's: its Genesis Token, its .skr name
// and its SKR stake. Each is read on its own, so one failing hides only itself.
export function readSeeker(wallet: string) {
  return cached(wallet, async () => {
    const owner = address(wallet)
    const [tokens, domain, stake, priceUsd] = await Promise.all([
      getSeekerGenesisTokens(rpc(), owner).catch(() => null),
      getPrimarySkrDomain(rpc(), owner)
        .then(async (primary) => primary ?? (await getSkrDomains(rpc(), owner))[0] ?? null)
        .catch(() => null),
      readStake(wallet).catch(() => undefined),
      readSkrPrice().catch(() => undefined),
    ])
    return {
      genesisTokens: tokens?.map((token) => String(token.mint)),
      domain: domain ? String(domain) : undefined,
      stake,
      skrPriceUsd: priceUsd,
    }
  })
}
