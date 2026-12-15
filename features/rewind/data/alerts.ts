import AsyncStorage from '@react-native-async-storage/async-storage'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { alertCrossed, settleAlerts, type Alert, type Quotes } from '@/shared/rewind-model'
import { getQuotes } from './api'
import { queryKeys } from './queries'

const key = 'rewind:alerts-v1'
const checkedKey = 'rewind:alerts-checked'
export const maxAlerts = 20
const none: Alert[] = []

// Alerts live on the device. Nothing about what a person watches is stored on the server.
export async function loadAlerts(): Promise<Alert[]> {
  try {
    const saved: unknown = JSON.parse((await AsyncStorage.getItem(key)) ?? '[]')
    if (!Array.isArray(saved)) return []
    return saved.filter(
      (item): item is Alert =>
        typeof item?.id === 'string' && typeof item.mint === 'string' && Number.isFinite(item.target) && !!item.metric,
    )
  } catch {
    return []
  }
}

const saveAlerts = (alerts: Alert[]) => AsyncStorage.setItem(key, JSON.stringify(alerts))

// The tokens that still have an alert waiting, in a stable order.
export const watchedMints = (alerts: Alert[]) =>
  [...new Set(alerts.filter((alert) => !alert.firedAt).map((alert) => alert.mint))].sort()

// One check with no screen attached, for the background task: read what is
// saved, ask for live figures, record what crossed and return it.
export async function checkSavedAlerts() {
  const saved = await loadAlerts()
  const mints = watchedMints(saved)
  if (!mints.length) return { fired: [], quotes: [], waiting: 0 }
  const { quotes } = await getQuotes(mints)
  const now = new Date().toISOString()
  const { alerts, fired, changed } = settleAlerts(saved, quotes, now)
  await Promise.all([changed && saveAlerts(alerts), AsyncStorage.setItem(checkedKey, now)])
  return { fired, quotes, waiting: watchedMints(alerts).length }
}

// The saved alerts. Changes apply at once and are written in the background.
export function useAlerts() {
  const client = useQueryClient()
  const query = useQuery({ queryKey: queryKeys.alerts, queryFn: loadAlerts, staleTime: Infinity, gcTime: Infinity })
  const { mutate } = useMutation({
    mutationFn: saveAlerts,
    onMutate: (next) => void client.setQueryData(queryKeys.alerts, next),
  })
  const alerts = query.data ?? none
  const change = (edit: (current: Alert[]) => Alert[]) =>
    mutate(edit(client.getQueryData<Alert[]>(queryKeys.alerts) ?? alerts))
  return {
    alerts,
    // False while the list is being read from storage, when it may be out of date.
    settled: query.isSuccess && !query.isFetching,
    replace: mutate,
    add: (alert: Omit<Alert, 'id' | 'createdAt'>) =>
      change((current) =>
        [
          {
            ...alert,
            id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
            createdAt: new Date().toISOString(),
          },
          // Setting the same level twice replaces the earlier alert.
          ...current.filter(
            (item) =>
              item.mint !== alert.mint ||
              item.metric !== alert.metric ||
              item.direction !== alert.direction ||
              item.target !== alert.target,
          ),
        ].slice(0, maxAlerts),
      ),
    remove: (id: string) => change((current) => current.filter((item) => item.id !== id)),
    // Watch a reached alert again from where the figure stands now. If it is
    // still past the target, it waits to come back before it can fire again.
    rearm: (id: string, value?: number) =>
      change((current) =>
        current.map((item) =>
          item.id === id
            ? {
                ...item,
                from: value,
                firedAt: undefined,
                firedValue: undefined,
                past: value !== undefined && alertCrossed(item, value),
              }
            : item,
        ),
      ),
    // Background checks write straight to storage, so the list is read again when the app returns.
    reload: () => void client.invalidateQueries({ queryKey: queryKeys.alerts }),
  }
}

// When the background check last ran to the end, so the app can show that alerts are being watched.
export function useLastBackgroundCheck() {
  return useQuery({
    queryKey: [...queryKeys.alerts, 'checked'],
    queryFn: () => AsyncStorage.getItem(checkedKey),
    staleTime: 0,
  }).data
}

// Live figures for a set of tokens, refreshed every minute while a screen is using them.
export function useQuotes(mints: string[]) {
  const sorted = [...new Set(mints)].sort()
  return useQuery<Quotes>({
    queryKey: queryKeys.quotes(sorted),
    queryFn: ({ signal }) => getQuotes(sorted, signal),
    enabled: sorted.length > 0,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  })
}
