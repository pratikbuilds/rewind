import { queryOptions, useQueries, useQuery } from '@tanstack/react-query'
import {
  joinWalletParts,
  walletParts,
  type AssetDetail,
  type Holdings,
  type Mood,
  type Seeker,
  type WalletPart,
  type WalletPartName,
  type WalletRecord,
} from '@/shared/rewind-model'
import { getAssetDetail, getHoldings, getMood, getSeeker, getSkrOwner, getWalletPart } from './api'
import { exampleDetail, exampleHoldings, exampleRecord } from './example'

// Every read in the app goes through TanStack Query, the bundled example
// included, so screens load, cache, refresh and fail the same way.
export const queryKeys = {
  wallet: (address: string, part: WalletPartName | 'example') => ['rewind', 'wallet', address, part] as const,
  asset: (source: 'example' | 'live', mint: string) => ['rewind', 'asset', source, mint] as const,
  preferences: ['rewind', 'preferences'] as const,
  alerts: ['rewind', 'alerts'] as const,
  mood: ['rewind', 'mood'] as const,
  seeker: (address: string) => ['rewind', 'seeker', address] as const,
  name: (name: string) => ['rewind', 'name', name] as const,
  holdings: (address: string) => ['rewind', 'holdings', address] as const,
  widget: (wallet: string, name: string) => ['rewind', 'widget', wallet, name] as const,
  quotes: (mints: string[]) => ['rewind', 'quotes', mints.join()] as const,
}

const fresh = 60_000

// A wallet's record. A live wallet is asked for in parts, all at once, and
// shows as soon as its latest moves arrive. The rest of the month, older months
// and native SOL join the record when they land. The example resolves from the bundle.
export function useWalletRecord(wallet: { address?: string; example: boolean; enabled: boolean }) {
  const example = useQuery<WalletRecord>({
    queryKey: queryKeys.wallet('example', 'example'),
    queryFn: () => exampleRecord,
    initialData: exampleRecord,
    enabled: wallet.enabled && wallet.example,
    staleTime: Infinity,
  })
  const address = wallet.address
  const parts = useQueries({
    queries: walletParts.map((part) =>
      queryOptions<WalletPart>({
        queryKey: queryKeys.wallet(address ?? 'none', part),
        queryFn: ({ signal }) => getWalletPart(address!, part, signal),
        enabled: wallet.enabled && !wallet.example && !!address,
        staleTime: fresh,
        retry: false,
      }),
    ),
  })
  if (wallet.example) return { ...pick(example), loadingMore: false }
  const waiting = walletParts.filter((_, i) => parts[i].isFetching && !parts[i].data)
  const loaded = Object.fromEntries(walletParts.map((part, i) => [part, parts[i].data]))
  const recent = parts[walletParts.indexOf('recent')]
  const data = joinWalletParts(loaded, waiting)
  return {
    data,
    isFetching: recent.isFetching,
    // Only the past 30 days are needed for a record. A failed older part leaves it partial.
    isError: recent.isError,
    refetch: () => Promise.all(parts.map((part) => part.refetch())),
    loadingMore: !!data && waiting.length > 0,
  }
}

const pick = <T>(query: { data: T; isFetching: boolean; isError: boolean; refetch: () => Promise<unknown> }) => ({
  data: query.data as T | undefined,
  isFetching: query.isFetching,
  isError: query.isError,
  refetch: query.refetch,
})

// Daily candles and pools for one asset. Null means the source has nothing for it.
function assetDetail(mint: string, example: boolean) {
  return queryOptions<AssetDetail | null>({
    queryKey: queryKeys.asset(example ? 'example' : 'live', mint),
    queryFn: ({ signal }) => (example ? (exampleDetail(mint) ?? null) : getAssetDetail(mint, signal)),
    initialData: example ? (exampleDetail(mint) ?? null) : undefined,
    staleTime: example ? Infinity : fresh,
    retry: false,
  })
}

export const useAssetDetail = (mint: string, example: boolean) => useQuery(assetDetail(mint, example))

// Market history for several assets at once, sharing the asset screen's cache.
export function useMarketHistory(mints: string[], example: boolean) {
  const results = useQueries({ queries: mints.map((mint) => assetDetail(mint, example)) })
  return new Map<string, AssetDetail | undefined>(mints.map((mint, i) => [mint, results[i]?.data ?? undefined]))
}

// What the wallet holds now. The example wallet holds what its sample activity left it with.
export function useHoldings({ address, example }: { address?: string; example: boolean }) {
  return useQuery<Holdings>({
    queryKey: queryKeys.holdings(example ? 'example' : (address ?? '')),
    queryFn: ({ signal }) => (example ? exampleHoldings : getHoldings(address!, signal)),
    enabled: example || !!address,
    staleTime: 60_000,
  })
}

// Seeker Genesis Token, .skr name and SKR stake for a real wallet. It is extra:
// if it fails, the record simply carries no Seeker marks.
export function useSeeker(address?: string) {
  return useQuery<Seeker>({
    queryKey: queryKeys.seeker(address ?? ''),
    queryFn: ({ signal }) => getSeeker(address!, signal),
    enabled: !!address,
    staleTime: 300_000,
    retry: false,
  })
}

// The wallet behind a .skr name. Null means nobody has it.
export function useSkrOwner(name?: string) {
  return useQuery<string | null>({
    queryKey: queryKeys.name(name ?? ''),
    queryFn: async ({ signal }) => (await getSkrOwner(name!, signal)).address,
    enabled: !!name,
    staleTime: fresh,
    retry: false,
  })
}

// The market's daily fear and greed reading. It changes once a day.
export function useMood(enabled: boolean) {
  return useQuery<Mood>({
    queryKey: queryKeys.mood,
    queryFn: ({ signal }) => getMood(signal),
    enabled,
    staleTime: 3_600_000,
    retry: false,
  })
}

// What each wallet holds now, by address. A wallet still loading, or one that
// failed, is left out: an unknown value is never counted as zero.
export function useWalletValues(addresses: string[]) {
  const results = useQueries({
    queries: addresses.map((address) => ({
      queryKey: queryKeys.holdings(address),
      queryFn: ({ signal }: { signal: AbortSignal }) => getHoldings(address, signal),
      staleTime: 60_000,
    })),
  })
  const values: Record<string, number | undefined> = {}
  addresses.forEach((address, index) => (values[address] = results[index]?.data?.totalUsd))
  return values
}
