import type {
  AssetDetail,
  Holdings,
  LatestSwap,
  Mood,
  Quotes,
  Seeker,
  WalletPart,
  WalletPartName,
} from '@/shared/rewind-model'

const origin = process.env.EXPO_PUBLIC_REWIND_API_URL || (__DEV__ ? 'http://127.0.0.1:8787' : '')

// Token artwork paths from the API are relative to it.
export const apiUrl = (path: string) => (/^https?:/.test(path) ? path : origin ? new URL(path, origin).href : undefined)

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  if (!origin) throw new Error('Wallet history service is unavailable.')
  const response = await fetch(new URL(path, origin), { signal })
  if (!response.ok) throw new Error('Wallet or market data is temporarily unavailable.')
  return response.json()
}

export const getWalletPart = (address: string, part: WalletPartName, signal: AbortSignal) =>
  get<WalletPart>(`/api/wallet/${encodeURIComponent(address)}?part=${part}`, signal)
export const getAssetDetail = (mint: string, signal: AbortSignal) =>
  get<AssetDetail>(`/api/asset/${encodeURIComponent(mint)}`, signal)
export const getHoldings = (address: string, signal: AbortSignal) =>
  get<Holdings>(`/api/holdings/${encodeURIComponent(address)}`, signal)
export const getLatestSwap = (address: string, signal?: AbortSignal) =>
  get<LatestSwap>(`/api/latest/${encodeURIComponent(address)}`, signal)
export const getSeeker = (address: string, signal: AbortSignal) =>
  get<Seeker>(`/api/seeker/${encodeURIComponent(address)}`, signal)
export const getSkrOwner = (name: string, signal: AbortSignal) =>
  get<{ address: string | null }>(`/api/name?name=${encodeURIComponent(name)}`, signal)
export const getMood = (signal: AbortSignal) => get<Mood>('/api/mood', signal)
export const getQuotes = (mints: string[], signal?: AbortSignal) =>
  get<Quotes>(`/api/quotes?mints=${mints.join(',')}`, signal)
