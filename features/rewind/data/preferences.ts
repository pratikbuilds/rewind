import AsyncStorage from '@react-native-async-storage/async-storage'
import { isAddress } from '@solana/kit'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { queryKeys } from './queries'

// Which record the app opens on. A connected wallet's address comes from the
// wallet session, so only the choice is stored.
export type Source = { kind: 'example' | 'connected' } | { kind: 'address'; address: string }
// A wallet the user keeps in Rewind. Whether it is connected is not stored:
// that is true only while the wallet app's session names this address.
export type SavedWallet = { address: string; name?: string }
export type Preferences = { source: Source | null; walkthroughSeen: boolean; wallets: SavedWallet[] }

const keys = {
  source: 'rewind:wallet-view',
  walkthrough: 'rewind:walkthrough-v1',
  wallets: 'rewind:wallets-v1',
  // The list before wallets could be named. Read once, to carry it over.
  recents: 'rewind:recent-wallets',
}
export const maxWallets = 12
export const maxName = 24
const none: Preferences = { source: null, walkthroughSeen: false, wallets: [] }

function parse<T>(value: string | null, fallback: T): unknown {
  try {
    return value ? JSON.parse(value) : fallback
  } catch {
    return fallback
  }
}

// Stored values are checked on the way in. Anything unrecognised is dropped.
async function load(): Promise<Preferences> {
  const [[, source], [, walkthrough], [, wallets], [, recents]] = await AsyncStorage.multiGet([
    keys.source,
    keys.walkthrough,
    keys.wallets,
    keys.recents,
  ])
  const saved = parse(source, null) as Source | null
  const list = parse(wallets ?? recents, [])
  return {
    source:
      saved?.kind === 'example' || saved?.kind === 'connected'
        ? { kind: saved.kind }
        : saved?.kind === 'address' && typeof saved.address === 'string' && isAddress(saved.address)
          ? { kind: 'address', address: saved.address }
          : null,
    walkthroughSeen: !!walkthrough,
    wallets: Array.isArray(list)
      ? list
          .flatMap((item: unknown): SavedWallet[] => {
            const entry = typeof item === 'string' ? { address: item } : (item as Partial<SavedWallet> | null)
            if (typeof entry?.address !== 'string' || !isAddress(entry.address)) return []
            const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, maxName) : ''
            return [name ? { address: entry.address, name } : { address: entry.address }]
          })
          .slice(0, maxWallets)
      : [],
  }
}

async function save(next: Preferences) {
  await AsyncStorage.multiSet([
    [keys.source, JSON.stringify(next.source)],
    [keys.wallets, JSON.stringify(next.wallets)],
    ...(next.walkthroughSeen ? [[keys.walkthrough, 'done'] as [string, string]] : []),
  ])
}

// On-device preferences. `update` applies a change at once and writes it in
// the background, so a slow or failed write never blocks the screen.
export function usePreferences() {
  const client = useQueryClient()
  const query = useQuery({
    queryKey: queryKeys.preferences,
    queryFn: () => load().catch(() => none),
    staleTime: Infinity,
    gcTime: Infinity,
  })
  const { mutate } = useMutation({
    mutationFn: save,
    onMutate: (next) => void client.setQueryData(queryKeys.preferences, next),
  })
  const preferences = query.data ?? none
  return {
    ready: !query.isPending,
    preferences,
    update: (change: Partial<Preferences>) =>
      mutate({ ...(client.getQueryData<Preferences>(queryKeys.preferences) ?? preferences), ...change }),
  }
}

// Adds a wallet, or changes the name of one already saved. The list keeps
// the order wallets were added in, so a row never moves under a thumb.
export function withWallet(wallets: SavedWallet[], address: string, name?: string): SavedWallet[] {
  const clean = name?.trim().slice(0, maxName)
  const existing = wallets.find((item) => item.address === address)
  if (!existing) return [...wallets, clean ? { address, name: clean } : { address }].slice(-maxWallets)
  if (name === undefined) return wallets
  return wallets.map((item) => (item.address === address ? (clean ? { address, name: clean } : { address }) : item))
}
