import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Keyboard, Linking, StyleSheet, Text, TextInput, View } from 'react-native'
import {
  alertMetrics,
  closeOn,
  dateLabel,
  eventsWith,
  metricLabel,
  metricValue,
  percentChange,
  percentLabel,
  shortAddress,
  swapUrl,
  type AlertMetric,
  type Asset,
  type WalletEvent,
} from '@/shared/rewind-model'
import { useNotificationPermission } from '../alert-delivery'
import { maxAlerts, useAlerts, useQuotes } from '../data/alerts'
import { useAssetDetail } from '../data/queries'
import { tick } from '../haptics'
import { Button, Chip, colors, Credit, Row, TokenIcon, ui } from '../ui'
import { AlertRow } from './AlertRow'

type Level = { title: string; caption?: string; target: number; reason?: string }

const tidy = (value: number) => Number(value.toPrecision(4))
const did = {
  swap: ['bought', 'sold'],
  receive: ['received it', 'received it'],
  send: ['sent it', 'sent it'],
  stake: ['staked', 'staked'],
}

// Levels worth watching that come from this wallet's own record: the price
// each recent event happened at. A swap's own price is used when CoinGecko
// reports it, and that day's close otherwise.
function ownLevels(asset: Asset, events: WalletEvent[], closes: Parameters<typeof closeOn>[0], now: number) {
  const levels: Level[] = []
  for (const event of eventsWith(events, asset.mint)) {
    const leg = event.movements.find((movement) => movement.mint === asset.mint)
    const then = tidy(
      event.movements.find((movement) => movement.mint === asset.mint && movement.referenceUsd !== undefined)
        ?.referenceUsd ??
        closeOn(closes, event.time) ??
        NaN,
    )
    const change = percentChange(now, then)
    // A level the price is already sitting on would fire at once.
    if (!leg || change === undefined || Math.abs(change) < 0.5 || levels.some((level) => level.target === then))
      continue
    const what = did[event.kind][leg.direction === 'in' ? 0 : 1]
    levels.push({
      title: `Back to your ${dateLabel(event.time)} price`,
      caption: `Where you ${what} · ${percentLabel(change)} from now`,
      target: then,
      reason: `Where you ${what} on ${dateLabel(event.time)}`,
    })
    if (levels.length === 3) break
  }
  return levels
}

// Round steps from where the figure stands now.
function steps(metric: AlertMetric, now: number): Level[] {
  const by = (percent: number, title: string) => ({ title, target: tidy(now * (1 + percent / 100)) })
  if (metric === 'price') return [by(10, 'Up 10%'), by(-10, 'Down 10%'), by(25, 'Up 25%'), by(-25, 'Down 25%')]
  if (metric === 'liquidity') return [by(-25, 'Falls by a quarter'), by(-50, 'Falls by half'), by(100, 'Doubles')]
  if (metric === 'holders')
    return [by(-5, 'Loses 5% of holders'), by(10, 'Gains 10% more holders')].map((level) => ({
      ...level,
      target: Math.round(level.target),
    }))
  return [
    { title: 'Concentrates by 5 points', target: Math.min(100, Number((now + 5).toFixed(1))) },
    { title: 'Spreads out by 5 points', target: Math.max(0, Number((now - 5).toFixed(1))) },
  ].filter((level) => level.target !== now)
}

const explain: Record<AlertMetric, string> = {
  price: 'A notification when the price crosses a level.',
  liquidity: 'The dollars sitting in this token’s pools. A sharp fall makes it harder to sell.',
  holders: 'How many wallets hold this token.',
  top10: 'The share of supply held by the ten largest wallets. A rising share means fewer hands control it.',
}
const ask: Record<AlertMetric, string> = {
  price: 'Price in USD',
  liquidity: 'Liquidity in USD',
  holders: 'Number of holders',
  top10: 'Share in percent',
}

// Alerts for one token: what is being watched, then levels to add. Levels
// come from the wallet's own record first, then round steps, then any figure.
export function AlertSheet({
  asset,
  events,
  example,
  level,
}: {
  asset: Asset
  events: WalletEvent[]
  example: boolean
  // A price level chosen elsewhere, such as on a transaction. It is set as soon as the live price is known.
  level?: { target: number; reason: string }
}) {
  const { alerts, add, remove, rearm } = useAlerts()
  const permission = useNotificationPermission()
  const query = useQuotes([asset.mint])
  const quote = query.data?.quotes.find((item) => item.mint === asset.mint)
  const closes = useAssetDetail(asset.mint, example).data ?? undefined
  const [metric, setMetric] = useState<AlertMetric>('price')
  const [input, setInput] = useState('')

  const mine = alerts.filter((alert) => alert.mint === asset.mint)
  const full = alerts.length >= maxAlerts
  const now = metricValue(quote, metric)
  const custom = Number(input.replace(/[$,%\s]/g, ''))
  const customValid = input.trim() !== '' && Number.isFinite(custom) && custom >= 0 && custom !== now
  const levels =
    now === undefined || now <= 0
      ? []
      : [...(metric === 'price' ? ownLevels(asset, events, closes, now) : []), ...steps(metric, now)]
  const watched = (target: number) =>
    mine.some((alert) => !alert.firedAt && alert.metric === metric && alert.target === target)

  const create = (target: number, reason?: string, on = metric) => {
    const now = metricValue(quote, on)
    if (now === undefined || target === now || full) return
    add({
      mint: asset.mint,
      symbol: asset.symbol,
      name: asset.name,
      image: asset.image ?? quote?.image,
      metric: on,
      direction: target > now ? 'above' : 'below',
      target,
      from: now,
      reason,
    })
    tick()
    void permission.ask().catch(() => undefined)
  }
  const set = (target: number, reason?: string) => {
    create(target, reason)
    setInput('')
    Keyboard.dismiss()
  }

  const price = quote?.priceUsd
  const asked = useRef(false)
  useEffect(() => {
    if (!level || asked.current || price === undefined) return
    asked.current = true
    if (!mine.some((alert) => !alert.firedAt && alert.metric === 'price' && alert.target === level.target))
      create(level.target, level.reason, 'price')
  })

  return (
    <>
      <View style={styles.identity}>
        <TokenIcon asset={asset} size={48} />
        <View style={styles.flex}>
          <Text style={styles.token}>
            {asset.name === asset.symbol ? asset.symbol : `${asset.name} · ${asset.symbol}`}
          </Text>
          <Text style={ui.muted}>Solana · {shortAddress(asset.mint)}</Text>
        </View>
      </View>

      {quote ? (
        <View style={styles.live}>
          <Text style={ui.heading}>{metricLabel('price', quote.priceUsd)}</Text>
          {quote.change24h !== undefined && (
            <Text style={[styles.change, { color: quote.change24h < 0 ? colors.orange : colors.mint }]}>
              {percentLabel(quote.change24h)} · 24h
            </Text>
          )}
        </View>
      ) : query.isError ? (
        <View style={styles.gap}>
          <Text style={ui.muted}>Live figures are unavailable, so a new alert can’t be set right now.</Text>
          <Button kind="outline" label="Try again" onPress={() => void query.refetch()} />
        </View>
      ) : (
        <ActivityIndicator color={colors.lav} style={styles.loading} />
      )}

      {quote && <Credit observedAt={query.data?.observedAt} />}
      {example && <Text style={ui.muted}>Sample trades, live alerts. This phone checks real market prices.</Text>}
      {permission.blocked && mine.length > 0 && (
        <Row
          icon="alert"
          title="Notifications are off"
          caption="Alerts still show here. Turn notifications on in Settings to be told when one is reached."
          trailing="open"
          onPress={() => void Linking.openSettings()}
        />
      )}

      {mine.length > 0 && (
        <View>
          <Text style={ui.section}>Watching</Text>
          {mine.map((alert) => (
            <AlertRow
              key={alert.id}
              alert={alert}
              value={metricValue(quote, alert.metric)}
              onRemove={() => remove(alert.id)}
              onRearm={() => rearm(alert.id, metricValue(quote, alert.metric))}
            />
          ))}
        </View>
      )}

      {quote && (
        <View style={styles.gap}>
          <Text style={ui.section}>New alert</Text>
          <View style={styles.chips}>
            {(Object.keys(alertMetrics) as AlertMetric[]).map((item) => (
              <Chip
                key={item}
                label={alertMetrics[item]}
                selected={item === metric}
                onPress={() => {
                  setMetric(item)
                  setInput('')
                }}
              />
            ))}
          </View>
          <Text style={ui.muted}>{explain[metric]}</Text>
          {now === undefined ? (
            <Text style={ui.muted}>CoinGecko has no {alertMetrics[metric].toLowerCase()} figure for this token.</Text>
          ) : (
            <>
              {metric !== 'price' && (
                <Text style={styles.now}>
                  {metricLabel(metric, now)}
                  <Text style={ui.muted}> now</Text>
                </Text>
              )}
              {(metric === 'holders' || metric === 'top10') && !!quote.largestHolders?.length && (
                <Text style={ui.muted}>
                  Largest wallets hold{' '}
                  {quote.largestHolders
                    .map((holder) => `${Number(holder.percent.toFixed(1))}%${holder.label ? ` (${holder.label})` : ''}`)
                    .join(', ')}
                  .
                </Text>
              )}
              {full ? (
                <Text style={ui.muted}>
                  You are watching {maxAlerts} alerts, the most Rewind keeps. Remove one to add another.
                </Text>
              ) : (
                <>
                  <View style={styles.custom}>
                    <TextInput
                      accessibilityLabel={ask[metric]}
                      placeholder={ask[metric]}
                      placeholderTextColor={colors.mute}
                      value={input}
                      onChangeText={setInput}
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      onSubmitEditing={() => customValid && set(custom)}
                      style={styles.input}
                    />
                    <Button label="Set" disabled={!customValid} onPress={() => set(custom)} style={styles.set} />
                  </View>
                  <View>
                    {levels.map((level) => (
                      <Row
                        key={level.title}
                        icon={level.reason ? 'history' : level.target > now ? 'rise' : 'fall'}
                        title={level.title}
                        caption={level.caption}
                        right={metricLabel(metric, level.target)}
                        trailing={watched(level.target) ? 'check' : 'add'}
                        onPress={() => !watched(level.target) && set(level.target, level.reason)}
                      />
                    ))}
                  </View>
                </>
              )}
            </>
          )}
        </View>
      )}

      <Button
        kind="outline"
        icon="swap"
        label={`Swap ${asset.symbol} on Jupiter`}
        onPress={() => void Linking.openURL(swapUrl(asset.mint))}
      />
      <Text style={ui.muted}>
        Checked every minute while open. Android schedules background checks at least 15 minutes apart. Swaps open in
        Jupiter for separate wallet approval.
      </Text>
    </>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: 10 },
  identity: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  token: { fontSize: 20, color: colors.ink, fontWeight: '500', letterSpacing: -0.6 },
  live: { flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' },
  change: { fontSize: 15, fontVariant: ['tabular-nums'] },
  loading: { alignSelf: 'flex-start', paddingVertical: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  now: { color: colors.ink, fontSize: 22, fontWeight: '500', letterSpacing: -0.7 },
  // Above the suggestions, where the keyboard can't cover it.
  custom: { flexDirection: 'row', gap: 9, paddingTop: 4 },
  set: { minWidth: 84 },
  input: {
    flex: 1,
    minHeight: 51,
    color: colors.ink,
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 10,
    padding: 11,
    fontSize: 15,
  },
})
