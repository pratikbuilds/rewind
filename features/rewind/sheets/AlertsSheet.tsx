import { isAddress } from '@solana/kit'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Linking, StyleSheet, Text, TextInput, View } from 'react-native'
import {
  dateLabel,
  eventsWith,
  metricValue,
  plural,
  type Alert,
  type Asset,
  type WalletEvent,
} from '@/shared/rewind-model'
import { useNotificationPermission } from '../alert-delivery'
import { useAlerts, useLastBackgroundCheck, useQuotes } from '../data/alerts'
import { getQuotes } from '../data/api'
import { queryKeys } from '../data/queries'
import { AssetRow, Button, colors, Credit, Row, ui } from '../ui'
import { AlertRow } from './AlertRow'

// Every alert on this device, reached ones first, then a way to start a new
// one: a token from the record, or any Solana token by its address.
export function AlertsSheet({
  assets,
  events,
  openAlert,
}: {
  assets: Asset[]
  events: WalletEvent[]
  openAlert: (asset: Asset) => void
}) {
  const client = useQueryClient()
  const { alerts, remove, rearm } = useAlerts()
  const permission = useNotificationPermission()
  const checked = useLastBackgroundCheck()
  const [input, setInput] = useState('')
  const [finding, setFinding] = useState(false)
  const [error, setError] = useState<string>()

  const quote = (mint: string) => query.data?.quotes.find((item) => item.mint === mint)
  const reached = alerts.filter((alert) => alert.firedAt).sort((a, b) => b.firedAt!.localeCompare(a.firedAt!))
  const waiting = alerts.filter((alert) => !alert.firedAt)
  const assetOf = (alert: Alert): Asset =>
    assets.find((asset) => asset.mint === alert.mint) ?? {
      mint: alert.mint,
      symbol: alert.symbol,
      name: alert.name,
      image: alert.image,
    }
  // The tokens this wallet touches most are the likeliest to be worth watching.
  const suggested = assets
    .map((asset) => ({ asset, count: eventsWith(events, asset.mint).length }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
  // One request covers the alerts and the suggestions, so every price on this sheet is live.
  const query = useQuotes([...alerts.map((alert) => alert.mint), ...suggested.map(({ asset }) => asset.mint)])

  const find = async () => {
    const mint = input.trim()
    if (!isAddress(mint)) return setError('Enter a Solana token address.')
    setFinding(true)
    setError(undefined)
    try {
      const found = await client.fetchQuery({
        queryKey: queryKeys.quotes([mint]),
        queryFn: ({ signal }) => getQuotes([mint], signal),
        staleTime: 30_000,
      })
      const token = found.quotes[0]
      // Tokens are only ever identified by address. A missing name means CoinGecko doesn't index it.
      if (!token?.symbol) return setError('CoinGecko has no token at that address on Solana.')
      setInput('')
      openAlert({
        mint,
        symbol: token.symbol,
        name: token.name ?? token.symbol,
        image: token.image,
        priceUsd: token.priceUsd,
      })
    } catch {
      setError('Token lookup is unavailable right now. Try again.')
    } finally {
      setFinding(false)
    }
  }

  const list = (items: Alert[]) =>
    items.map((alert) => (
      <AlertRow
        key={alert.id}
        alert={alert}
        token
        value={metricValue(quote(alert.mint), alert.metric)}
        onPress={() => openAlert(assetOf(alert))}
        onRemove={() => remove(alert.id)}
        onRearm={() => rearm(alert.id, metricValue(quote(alert.mint), alert.metric))}
      />
    ))

  return (
    <>
      {alerts.length === 0 && (
        <Text style={ui.muted}>
          Pick a token to watch its price, liquidity or holders. Rewind checks every minute while open. Android
          schedules background checks, so alerts can arrive later.
        </Text>
      )}
      {alerts.length > 0 && permission.granted === false && (
        <Row
          icon="alert"
          title={permission.blocked ? 'Notifications are off' : 'Turn on notifications'}
          caption="Without them, a reached alert only shows here."
          trailing={permission.blocked ? 'open' : 'next'}
          onPress={() => void (permission.blocked ? Linking.openSettings() : permission.ask())}
        />
      )}
      {reached.length > 0 && (
        <View>
          <Text style={ui.section}>Reached</Text>
          {list(reached)}
        </View>
      )}
      {waiting.length > 0 && (
        <View>
          <Text style={ui.section}>Watching</Text>
          {list(waiting)}
          {query.isError && <Text style={ui.muted}>Live figures are unavailable right now.</Text>}
          <Text style={ui.muted}>
            Checked every minute while open. Android schedules background checks at least 15 minutes apart.
            {checked ? ` Last checked in the background ${dateLabel(checked)}, ${checked.slice(11, 16)} UTC.` : ''}
          </Text>
        </View>
      )}

      <View>
        <Text style={ui.section}>Watch a token</Text>
        {suggested.map(({ asset, count }) => (
          <AssetRow
            key={asset.mint}
            asset={{ ...asset, priceUsd: quote(asset.mint)?.priceUsd }}
            caption={plural(count, 'event') + ' on this record'}
            onPress={() => openAlert(asset)}
          />
        ))}
      </View>
      <View style={styles.find}>
        <Text style={ui.muted}>Or any Solana token CoinGecko tracks, by its address.</Text>
        <TextInput
          accessibilityLabel="Solana token address"
          placeholder="Token address"
          placeholderTextColor={colors.mute}
          value={input}
          onChangeText={(value) => {
            setInput(value)
            setError(undefined)
          }}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          maxLength={64}
          returnKeyType="search"
          onSubmitEditing={() => void find()}
          style={styles.input}
        />
        <Button
          kind="outline"
          label={finding ? 'Looking…' : 'Find token'}
          disabled={finding || !input.trim()}
          onPress={() => void find()}
        />
        {error && (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {error}
          </Text>
        )}
      </View>
      <Credit observedAt={query.data?.observedAt} />
    </>
  )
}

const styles = StyleSheet.create({
  find: { gap: 9 },
  input: {
    minHeight: 51,
    color: colors.ink,
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 10,
    padding: 11,
    fontSize: 15,
  },
  error: { color: colors.error, fontSize: 14, lineHeight: 20 },
})
