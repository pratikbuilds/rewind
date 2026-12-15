import { clearInitialURL, getLinkingURL } from 'expo-linking'
import { useRouter, type Href } from 'expo-router'
import { startTransition, useCallback, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from 'react'
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { useNetwork } from '@/features/network/use-network'
import {
  dateLabel,
  monthLabel,
  replayHighlights,
  shortAddress,
  utcMonth,
  type ActivityKind,
  type Alert,
  type Asset,
  type WalletEvent,
  plural,
} from '@/shared/rewind-model'
import { ActivityFeed } from './ActivityFeed'
import { Assets } from './Assets'
import { useAlertDelivery } from './alert-delivery'
import { followWallet } from './data/widget'
import { followWatched } from './data/widget-watch'
import { refreshWidgets } from './widget/task'
import { useAlerts } from './data/alerts'
import { usePreferences, withWallet, type Source } from './data/preferences'
import { useSeeker, useWalletRecord } from './data/queries'
import { Pressing } from './record/pressing'
import { Header } from './Header'
import { Launch } from './Launch'
import { Moments } from './Moments'
import { Onboarding } from './Onboarding'
import { RecordDeck, type Tab } from './RecordDeck'
import { Search } from './Search'
import { AlertSheet } from './sheets/AlertSheet'
import { AlertsSheet } from './sheets/AlertsSheet'
import { AssetSheet } from './sheets/AssetSheet'
import { MonthSheet } from './sheets/MonthSheet'
import { PasteSheet } from './sheets/PasteSheet'
import { PeriodSheet } from './sheets/PeriodSheet'
import { ReplaySheet } from './sheets/ReplaySheet'
import { Sheet } from './sheets/Sheet'
import { TransactionSheet } from './sheets/TransactionSheet'
import { WalletSheet, walletName, type ListedWallet } from './sheets/WalletSheet'
import { WalletDetailSheet, WalletsSheet } from './sheets/WalletsSheet'
import { WidgetsSheet } from './sheets/WidgetsSheet'
import { Button, colors, Icon, ui } from './ui'

type Panel =
  | { kind: 'wallet' | 'wallets' | 'paste' | 'month' | 'digest' | 'summary' | 'alerts' | 'widgets' }
  | { kind: 'walletDetail'; address: string }
  | { kind: 'alert'; asset: Asset; level?: { target: number; reason: string } }
  | { kind: 'replay'; index: number }
  | { kind: 'asset'; asset: Asset }
  | { kind: 'event'; event: WalletEvent }

// The bottom bar holds whole-wallet places. The tabs under the record hold the selected month.
const places = [
  { name: 'Record', icon: 'record' },
  { name: 'Assets', icon: 'market' },
  { name: 'Search', icon: 'search' },
] as const
type Place = (typeof places)[number]['name']

const mainnet = 'solana:mainnet'
const none: WalletEvent[] = []
const day = 86_400_000
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10)

// The record: one wallet, one month at a time. This screen owns which wallet,
// month, day and sheet are showing. Data comes from the query hooks.
export function RewindScreen() {
  const router = useRouter()
  const wallet = useSeekerWallet()
  const network = useNetwork()
  const { ready, preferences, update } = usePreferences()
  const { source, wallets } = preferences
  const [replayingTour, setReplayingTour] = useState(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [parents, setParents] = useState<Panel[]>([])
  const [place, setPlace] = useState<Place>('Record')
  const [tab, setTab] = useState<Tab>('Moments')
  const [selectedMonth, setSelectedMonth] = useState<string>()
  // The day under the record's needle. Unset shows the whole month.
  const [selectedDay, setSelectedDay] = useState<number>()
  const [filter, setFilter] = useState<ActivityKind>()
  const [error, setError] = useState<string>()
  const [connecting, setConnecting] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  // One reading of the clock per visit keeps the week and month ranges steady across renders.
  const [now] = useState(Date.now)
  const window = useWindowDimensions()
  const compact = window.height < 660 || window.fontScale > 1.3
  const vinylSize = Math.min(326, window.width - 44, window.height * (compact ? 0.32 : 0.36))

  const tour = !preferences.walkthroughSeen || replayingTour
  const onboarding = !source || tour
  const example = source?.kind === 'example'
  const address =
    source?.kind === 'address' ? source.address : source?.kind === 'connected' ? wallet.account?.address : undefined
  const chain = source?.kind === 'address' ? mainnet : wallet.chain
  const recordQuery = useWalletRecord({ address, example, enabled: !onboarding && (example || chain === mainnet) })
  const record = recordQuery.data
  const allEvents = record?.events ?? none
  const assets = record?.assets ?? []
  const months = useMemo(() => [...new Set(allEvents.map((event) => utcMonth(event.time)))], [allEvents])
  const month = selectedMonth && months.includes(selectedMonth) ? selectedMonth : (months[0] ?? isoDay(now).slice(0, 7))
  const events = useMemo(() => allEvents.filter((event) => utcMonth(event.time) === month), [month, allEvents])
  // Replay runs forward in time through the month's highlights. The feed stays newest first.
  const highlights = useMemo(() => replayHighlights(events), [events])
  const dayKey = selectedDay ? `${month}-${String(selectedDay).padStart(2, '0')}` : undefined
  const seeker = useSeeker(example || onboarding || chain !== mainnet ? undefined : address).data
  const pressing = useMemo(
    () => ({ name: seeker?.domain, genesis: !!seeker?.genesisTokens?.length }),
    [seeker?.domain, seeker?.genesisTokens?.length],
  )
  // A .skr name is shown with the address beside it: anyone can send a name to any wallet.
  const connectedAddress = wallet.account?.address
  // One list for every surface: the connected wallet first, then the watched
  // ones in the order they were added. Connected is read from the wallet
  // session, never from storage, so the badge cannot go stale.
  const listed = useMemo<ListedWallet[]>(() => {
    const saved = wallets.find((item) => item.address === connectedAddress)
    const first = connectedAddress ? [saved ?? { address: connectedAddress as string }] : []
    return [...first, ...wallets.filter((item) => item.address !== connectedAddress)].map((item) => ({
      ...item,
      connected: item.address === connectedAddress,
      showing: !example && item.address === address,
    }))
  }, [wallets, connectedAddress, address, example])
  const givenName = wallets.find((item) => item.address === address)?.name
  const walletLabel = example
    ? 'Example wallet'
    : address
      ? (givenName ?? seeker?.domain ?? shortAddress(address))
      : 'Wallet'
  // Only the person's own wallet, or the sample, is spoken to as "you".
  const who =
    example || (!!address && address === connectedAddress) ? 'You' : (givenName ?? seeker?.domain ?? 'This wallet')
  const walletSeed = address || 'rewind-example'
  const mode = example ? 'example' : address && address === connectedAddress ? 'connected' : 'read-only'

  // Sheets stack: opening one from another keeps a way back.
  const close = () => {
    setError(undefined)
    setParents([])
    setPanel(null)
  }
  const open = (next: Panel) => {
    setError(undefined)
    if (panel) setParents((previous) => [...previous, panel])
    setPanel(next)
  }
  const back = () => {
    setError(undefined)
    setPanel(parents[parents.length - 1] ?? null)
    setParents(parents.slice(0, -1))
  }

  // `list` is the wallet list to save with the switch, when the caller has just changed it.
  const switchSource = (next: Source, list = wallets) => {
    update({
      source: next,
      walkthroughSeen: true,
      wallets: next.kind === 'address' ? withWallet(list, next.address) : list,
    })
    setReplayingTour(false)
    setSelectedMonth(undefined)
    setSelectedDay(undefined)
    setPlace('Record')
    setTab('Moments')
    setFilter(undefined)
    close()
  }
  const finishTour = () => {
    setReplayingTour(false)
    setError(undefined)
    update({ walkthroughSeen: true })
  }
  const connect = async () => {
    if (connecting) return
    setConnecting(true)
    setError(undefined)
    try {
      await wallet.signIn()
      switchSource({ kind: 'connected' })
    } catch (reason) {
      const code = (reason as { code?: string })?.code ?? ''
      setError(
        code === 'no-wallet-found'
          ? 'No Solana wallet on this phone. Install one, or watch an address.'
          : ['authorization-declined', 'request-declined', 'cancelled', 'session-closed'].includes(code)
            ? 'Sign-in cancelled. Try again, or watch an address.'
            : 'That signature didn’t check out. Try again, or watch an address.',
      )
    } finally {
      setConnecting(false)
    }
  }
  // Disconnecting ends the wallet app's session. The wallet stays in the list
  // as a watched address, and stays on screen if it was showing.
  const disconnect = () => {
    const leaving = connectedAddress
    void wallet
      .disconnect()
      .then(() => {
        if (!leaving) return close()
        if (source?.kind === 'connected') switchSource({ kind: 'address', address: leaving })
        else {
          update({ wallets: withWallet(wallets, leaving) })
          back()
        }
      })
      .catch(() => setError('Couldn’t disconnect. Try again.'))
  }
  // The connected wallet is shown through its session, so it keeps signing rights.
  const showWallet = (item: { address: string }, list = wallets) =>
    switchSource(
      item.address === connectedAddress ? { kind: 'connected' } : { kind: 'address', address: item.address },
      list,
    )
  const watch = (added: string, name?: string) => {
    showWallet({ address: added }, withWallet(wallets, added, name))
  }
  const removeWallet = (removed: string) => {
    const rest = wallets.filter((item) => item.address !== removed)
    if (removed !== address) {
      update({ wallets: rest })
      return back()
    }
    // The record on screen is gone: fall back to the next wallet, or the sample.
    const next = connectedAddress ?? rest[0]?.address
    if (next) showWallet({ address: next }, rest)
    else switchSource({ kind: 'example' }, rest)
  }

  const changeMonth = (next: string) => {
    setSelectedMonth(next)
    setSelectedDay(undefined)
  }
  // Turning fires for every day crossed. The feed follows as a transition so the disc stays smooth.
  const readDay = useCallback((next: number) => {
    startTransition(() => {
      setSelectedDay(next)
      setTab('Activity')
    })
  }, [])
  const showOnRecord = (event: WalletEvent) => {
    setSelectedMonth(utcMonth(event.time))
    setSelectedDay(Number(event.time.slice(8, 10)))
    setPlace('Record')
    setTab('Activity')
    setFilter(undefined)
    close()
  }
  const refresh = () => {
    setRefreshing(true)
    void recordQuery.refetch().finally(() => setRefreshing(false))
  }
  const openEvent = (event: WalletEvent) => open({ kind: 'event', event })
  const openAsset = (asset: Asset) => open({ kind: 'asset', asset })
  const openAlert = (asset: Asset, level?: { target: number; reason: string }) => open({ kind: 'alert', asset, level })
  // The home-screen widgets follow whichever record is on screen.
  const followed = onboarding ? undefined : example ? 'example' : chain === mainnet ? address : undefined
  useEffect(() => {
    if (followed)
      void followWallet(followed, { ...pressing, who })
        .then(() => refreshWidgets(['YourRecord', 'GotAway', 'TradeMemory', 'TradingMonth', 'Rewind']))
        .catch(() => {})
  }, [followed, pressing, who])
  // Only the wallets being watched, not the one that is connected.
  const watched = JSON.stringify(
    listed.filter((item) => !item.connected).map((item) => ({ address: item.address, name: item.name })),
  )
  useEffect(() => {
    if (ready)
      void followWatched(JSON.parse(watched))
        .then(() => refreshWidgets(['WhaleMove']))
        .catch(() => {})
  }, [ready, watched])
  const { alerts, settled } = useAlerts()
  useEffect(() => {
    if (settled) void refreshWidgets(['ClosestAlert']).catch(() => {})
  }, [alerts, settled])

  // A tapped notification or widget lands on that token's alerts, whatever was open before.
  const showAlert = (alert: Alert) => {
    setError(undefined)
    setParents([{ kind: 'alerts' }])
    setPanel({
      kind: 'alert',
      asset: assets.find((asset) => asset.mint === alert.mint) ?? {
        mint: alert.mint,
        symbol: alert.symbol,
        name: alert.name,
        image: alert.image,
      },
    })
  }

  // A tapped widget names what it was showing: a swap, a month, a watched
  // wallet's swap or an alert. The address comes from outside the app, so it
  // only ever picks from what is already here.
  const [linked, setLinked] = useState<{ event?: string; month?: string; wallet?: string; alert?: string }>()
  useEffect(() => {
    const read = (url?: string | null) => {
      const found: Record<string, string> = {}
      for (const [, name, value] of (url ?? '').matchAll(/[?&](event|month|wallet|alert)=([^&#]+)/g))
        found[name] = decodeURIComponent(value)
      if (found.month && !/^\d{4}-\d{2}$/.test(found.month)) return
      if (Object.keys(found).length) setLinked(found)
    }
    // Android can deliver a tap before this code is running, and React Native
    // drops it. Expo keeps it. Each link is cleared so it is followed only once.
    read(getLinkingURL())
    clearInitialURL()
    const subscription = Linking.addEventListener('url', ({ url }) => {
      read(url)
      clearInitialURL()
    })
    return () => subscription.remove()
  }, [])
  const { loadingMore } = recordQuery
  const openLink = useEffectEvent((link: NonNullable<typeof linked>) => {
    if (link.alert) {
      const alert = alerts.find((item) => item.mint === link.alert)
      setLinked(undefined)
      if (alert) showAlert(alert)
      return
    }
    if (link.wallet && link.wallet !== address) {
      // The swap is looked up once that wallet's record has loaded.
      if (listed.some((item) => item.address === link.wallet)) showWallet({ address: link.wallet })
      else setLinked(undefined)
      return
    }
    if (!record) return
    const event = allEvents.find((item) => item.id === link.event)
    // An older swap may still be loading.
    if (link.event && !event && loadingMore) return
    setLinked(undefined)
    setError(undefined)
    setParents([])
    setPanel(event ? { kind: 'event', event } : null)
    if (!link.month) return
    setSelectedMonth(link.month)
    setSelectedDay(undefined)
    setPlace('Record')
    setTab('Moments')
  })
  useEffect(() => {
    if (linked && ready && settled && !onboarding) startTransition(() => openLink(linked))
  }, [address, allEvents, linked, loadingMore, onboarding, ready, record, settled])

  const { reached } = useAlertDelivery(showAlert)

  // The seven completed days before today. The example is pinned to its snapshot.
  const weekEnd = example ? Date.parse('2026-12-13T00:00:00Z') : now
  const week = Array.from({ length: 7 }, (_, i) => isoDay(weekEnd - (7 - i) * day))
  const monthDays = () => {
    const asOf = record?.observedAt.slice(0, 10) ?? isoDay(now)
    const length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()
    // The current month stops at today rather than showing empty days ahead.
    return Array.from({ length: month === asOf.slice(0, 7) ? Number(asOf.slice(8)) : length }, (_, i) =>
      [month, String(i + 1).padStart(2, '0')].join('-'),
    )
  }
  const byDay = (dates: string[]) =>
    dates.map((date) => ({ day: date, events: allEvents.filter((e) => e.time.startsWith(date)) }))

  let sheet: { title: string; partial?: boolean; content: ReactNode } | undefined
  if (panel?.kind === 'wallet') {
    sheet = {
      title: source ? 'Wallets' : 'Choose how to explore',
      partial: true,
      content: (
        <WalletSheet
          wallets={listed}
          example={example}
          connecting={connecting}
          hasConnected={!!connectedAddress}
          onShow={showWallet}
          onConnect={() => void connect()}
          onWatch={() => open({ kind: 'paste' })}
          onExample={() => switchSource({ kind: 'example' })}
          onManage={source ? () => open({ kind: 'wallets' }) : undefined}
        />
      ),
    }
  } else if (panel?.kind === 'wallets') {
    sheet = {
      title: 'Manage wallets',
      content: (
        <WalletsSheet
          wallets={listed}
          connecting={connecting}
          onOpen={(item) => open({ kind: 'walletDetail', address: item.address })}
          onConnect={() => void connect()}
          onWatch={() => open({ kind: 'paste' })}
          onExample={() => switchSource({ kind: 'example' })}
          onWalkthrough={() => {
            close()
            setReplayingTour(true)
          }}
          onTools={
            __DEV__
              ? () => {
                  close()
                  router.push('/wallet-tools' as Href)
                }
              : undefined
          }
        />
      ),
    }
  } else if (panel?.kind === 'walletDetail') {
    const item = listed.find((entry) => entry.address === panel.address)
    if (item)
      sheet = {
        title: walletName(item),
        content: (
          <WalletDetailSheet
            key={item.address}
            wallet={item}
            onShow={() => showWallet(item)}
            onRename={(name) => update({ wallets: withWallet(wallets, item.address, name) })}
            onRemove={() => removeWallet(item.address)}
            onDisconnect={disconnect}
          />
        ),
      }
  } else if (panel?.kind === 'paste') {
    sheet = {
      title: 'Watch an address',
      content: <PasteSheet wallets={listed} onOpen={watch} />,
    }
  } else if (panel?.kind === 'month') {
    sheet = {
      title: 'Choose a month',
      partial: true,
      content: (
        <MonthSheet
          months={months}
          selected={month}
          events={allEvents}
          onPick={(picked) => {
            changeMonth(picked)
            close()
          }}
        />
      ),
    }
  } else if (panel?.kind === 'event') {
    sheet = {
      title: 'Transaction',
      content: (
        <TransactionSheet
          key={panel.event.id}
          event={panel.event}
          record={allEvents}
          who={who}
          assets={assets}
          example={example}
          wallet={walletLabel}
          walletAddress={example ? undefined : address}
          openAsset={openAsset}
          openAlert={openAlert}
          showOnRecord={() => showOnRecord(panel.event)}
        />
      ),
    }
  } else if (panel?.kind === 'replay' && highlights[panel.index]) {
    sheet = {
      title: monthLabel(month),
      content: (
        <ReplaySheet
          events={highlights}
          record={allEvents}
          assets={assets}
          index={panel.index}
          onIndex={(index) => setPanel({ kind: 'replay', index })}
          month={month}
          seed={walletSeed}
          size={Math.min(288, vinylSize)}
          example={example}
          total={events.length}
          openEvent={openEvent}
          done={close}
        />
      ),
    }
  } else if (panel?.kind === 'asset') {
    sheet = {
      title: 'Asset details',
      content: (
        <AssetSheet
          key={panel.asset.mint}
          asset={panel.asset}
          example={example}
          observedAt={record?.observedAt}
          openEvent={openEvent}
          openAlert={() => openAlert(panel.asset)}
          assets={assets}
          events={allEvents}
        />
      ),
    }
  } else if (panel?.kind === 'widgets') {
    sheet = {
      title: 'Home screen widgets',
      content: <WidgetsSheet wallet={followed ?? ''} />,
    }
  } else if (panel?.kind === 'alerts') {
    sheet = {
      title: 'Alerts',
      content: <AlertsSheet assets={assets} events={allEvents} openAlert={openAlert} />,
    }
  } else if (panel?.kind === 'alert') {
    sheet = {
      title: 'Alert',
      content: (
        <AlertSheet
          key={panel.asset.mint}
          asset={panel.asset}
          events={allEvents}
          example={example}
          level={panel.level}
        />
      ),
    }
  } else if (panel?.kind === 'summary' || panel?.kind === 'digest') {
    const digest = panel.kind === 'digest'
    sheet = {
      title: digest ? 'Past 7 days' : monthLabel(month),
      content: (
        <PeriodSheet
          days={byDay(digest ? week : monthDays())}
          assets={assets}
          example={example}
          openEvent={openEvent}
          coverage={record?.partial || record?.cut ? 'Some moves might be missing.' : undefined}
          cut={record?.cut}
        />
      ),
    }
  }

  const deck = (
    <RecordDeck
      size={vinylSize}
      seed={walletSeed}
      months={months}
      month={month}
      events={events}
      day={selectedDay}
      tab={tab}
      onDay={readDay}
      onMonth={changeMonth}
      onPickMonth={() => open({ kind: 'month' })}
      onTab={(next) => {
        if (next === 'Moments') setSelectedDay(undefined)
        setTab(next)
      }}
      onReplay={() => open({ kind: 'replay', index: 0 })}
      onSummary={() => open({ kind: 'summary' })}
    />
  )

  return (
    <Pressing.Provider value={pressing}>
      <SafeAreaView style={styles.screen}>
        <Header
          wallet={
            source && !tour
              ? {
                  seed: walletSeed,
                  label: walletLabel,
                  mode:
                    !example && !address
                      ? 'Select wallet'
                      : example
                        ? 'Sample'
                        : (givenName || seeker?.domain ? `${shortAddress(address ?? '')} · ` : '') +
                          (mode === 'connected' ? 'Signed in' : 'Watching'),
                  connected: mode === 'connected',
                  hint: example
                    ? 'Showing sample activity'
                    : mode === 'read-only'
                      ? 'Just watching this wallet'
                      : `Connected to ${network.selectedNetwork.label}`,
                }
              : undefined
          }
          onWallet={() => open({ kind: 'wallet' })}
          onAlerts={() => open({ kind: 'alerts' })}
          reached={reached}
        />

        {!ready ? null : onboarding ? (
          <Onboarding
            onConnect={() => void connect()}
            onPaste={() => open({ kind: 'paste' })}
            connecting={connecting}
            onSkip={() => switchSource({ kind: 'example' })}
            error={panel ? undefined : error}
            onDismiss={source ? finishTour : undefined}
          />
        ) : (
          <>
            {place !== 'Record' && (
              <ScrollView
                key={place + walletSeed}
                style={styles.flex}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.page}
              >
                <Text style={ui.heading} accessibilityRole="header">
                  {place}
                </Text>
                {recordQuery.isFetching && !record && <ActivityIndicator color={colors.lav} />}
                {place === 'Assets' ? (
                  <Assets
                    assets={assets}
                    events={allEvents}
                    wallet={walletLabel}
                    address={address}
                    example={example}
                    seeker={seeker}
                    observedAt={example ? record?.observedAt : undefined}
                    openAsset={openAsset}
                  />
                ) : (
                  <Search
                    events={allEvents}
                    assets={assets}
                    months={months}
                    partial={!!record?.partial}
                    openAsset={openAsset}
                    openEvent={openEvent}
                  />
                )}
              </ScrollView>
            )}
            {place === 'Record' && !compact && deck}
            {place === 'Record' && (
              <ScrollView
                key={compact ? walletSeed : month + tab + walletSeed}
                style={styles.flex}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.content}
                refreshControl={
                  example || !address ? undefined : (
                    <RefreshControl
                      refreshing={refreshing}
                      onRefresh={refresh}
                      tintColor={colors.lav}
                      colors={[colors.background]}
                      progressBackgroundColor={colors.lav}
                    />
                  )
                }
              >
                {compact && <View style={styles.compactDeck}>{deck}</View>}
                {recordQuery.isFetching && !record && <ActivityIndicator color={colors.lav} />}
                {recordQuery.isError && (
                  <View style={styles.callout}>
                    <Text style={ui.heading}>Couldn’t load this wallet</Text>
                    <Text style={ui.muted}>Check your internet and try again. The wallet is still saved.</Text>
                    <Button kind="outline" label="Try again" onPress={() => void recordQuery.refetch()} />
                    <Button kind="quiet" label="See the example" onPress={() => switchSource({ kind: 'example' })} />
                  </View>
                )}
                {!example && !address && (
                  <View style={styles.callout}>
                    <Text style={ui.muted}>Pick a wallet to play its record.</Text>
                    <Button label="Choose wallet" onPress={() => open({ kind: 'wallet' })} />
                  </View>
                )}
                {!example && address && chain !== mainnet && (
                  <View style={styles.callout}>
                    <Text style={ui.heading}>Rewind needs Mainnet</Text>
                    <Text style={ui.muted}>Switch your wallet to Mainnet, or look around the example.</Text>
                    <Button label="Open example" onPress={() => switchSource({ kind: 'example' })} />
                  </View>
                )}
                {record && (
                  <>
                    {tab === 'Moments' ? (
                      <Moments
                        events={events}
                        record={allEvents}
                        example={example}
                        counting={!!record.counting}
                        cut={!!record.cut}
                        who={who}
                        assets={assets}
                        openEvent={openEvent}
                        openSummary={() => open({ kind: 'summary' })}
                        openDigest={() => open({ kind: 'digest' })}
                        openWidgets={() => open({ kind: 'widgets' })}
                        digestCaption={
                          month === months[0] && allEvents.length
                            ? [
                                `${dateLabel(week[0])} – ${dateLabel(week[6])}`,
                                record.cut
                                  ? null
                                  : plural(
                                      allEvents.filter(({ time }) => week.includes(time.slice(0, 10))).length,
                                      'move',
                                    ),
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : undefined
                        }
                      />
                    ) : (
                      <ActivityFeed
                        events={events}
                        assets={assets}
                        day={dayKey}
                        filter={filter}
                        onFilter={setFilter}
                        onDay={setSelectedDay}
                        openEvent={openEvent}
                      />
                    )}
                    {!allEvents.length && !example && (
                      <Button kind="quiet" label="See the example" onPress={() => switchSource({ kind: 'example' })} />
                    )}
                    <Text style={styles.coverage}>{record.coverage}</Text>
                  </>
                )}
              </ScrollView>
            )}
            <View style={styles.places} accessibilityRole="tablist">
              {places.map(({ name, icon }) => (
                <Pressable
                  key={name}
                  accessibilityRole="tab"
                  accessibilityLabel={name}
                  accessibilityState={{ selected: place === name }}
                  onPress={() => setPlace(name)}
                  style={styles.place}
                >
                  <Icon name={icon} color={place === name ? colors.ink : colors.mute} size={22} />
                  <Text style={[styles.placeLabel, place === name && styles.placeSelected]}>{name}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {panel && sheet && (
          <Sheet
            key={panel.kind}
            title={sheet.title}
            back={parents.length ? back : undefined}
            close={close}
            fullScreen={!sheet.partial}
          >
            {sheet.content}
            {error && (
              <Text accessibilityLiveRegion="polite" style={styles.error}>
                {error}
              </Text>
            )}
          </Sheet>
        )}
        <Launch ready={ready && (onboarding || !!record || !recordQuery.isFetching)} />
      </SafeAreaView>
    </Pressing.Provider>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { paddingHorizontal: 22, paddingBottom: 14, paddingTop: 3 },
  compactDeck: { marginHorizontal: -22 },
  callout: { gap: 8, paddingVertical: 14 },
  coverage: { color: colors.mute, fontSize: 11, lineHeight: 17, paddingTop: 6 },
  page: { paddingHorizontal: 22, paddingTop: 6, paddingBottom: 20, gap: 10 },
  places: {
    flexDirection: 'row',
    paddingHorizontal: 22,
    paddingVertical: 8,
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  place: { flex: 1, minHeight: 48, gap: 4, alignItems: 'center', justifyContent: 'center' },
  placeLabel: { color: colors.mute, fontSize: 11 },
  placeSelected: { color: colors.ink },
  error: { color: colors.error, fontSize: 14, lineHeight: 20 },
})
