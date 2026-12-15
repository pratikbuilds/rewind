import { Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native'
import {
  cents,
  compactNumber,
  dateLabel,
  eventAmount,
  eventHeading,
  kinds,
  netMovements,
  percentLabel,
  shortAddress,
  madeOrLost,
  salesOf,
  timeLabel,
  usd,
  usdValue,
  type Asset,
  type WalletEvent,
} from '@/shared/rewind-model'
import { contextLine, contextMints, marketContext } from '../data/market-context'
import { useMarketHistory, useMood } from '../data/queries'
import { Button, colors, copy, Credit, EventGlyph, Icon, Row, TokenIcon, ui } from '../ui'

const noun = { swap: 'swap', receive: 'transfer', send: 'transfer', stake: 'stake' }

function Detail({ label, value, copyValue }: { label: string; value: string; copyValue?: string }) {
  return (
    <Pressable
      accessibilityRole={copyValue ? 'button' : 'text'}
      accessibilityLabel={`${label}, ${value}${copyValue ? ', copy' : ''}`}
      disabled={!copyValue}
      onPress={() => copyValue && copy(copyValue)}
      style={({ pressed }) => [styles.detail, pressed && { opacity: 0.55 }]}
    >
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue} numberOfLines={1}>
        {value}
      </Text>
      {copyValue && <Icon name="copy" color={colors.mute} size={16} />}
    </Pressable>
  )
}

export function TransactionSheet({
  event,
  record,
  who,
  assets,
  example,
  wallet,
  walletAddress,
  openAsset,
  openAlert,
  showOnRecord,
}: {
  event: WalletEvent
  // Every event on the record, to find what was paid for a token sold here.
  record: WalletEvent[]
  who: string
  assets: Asset[]
  example: boolean
  wallet: string
  walletAddress?: string
  openAsset: (asset: Asset) => void
  // Opens the asset's alerts and sets one at this level, judged against the live price.
  openAlert: (asset: Asset, level: { target: number; reason: string }) => void
  showOnRecord: () => void
}) {
  const history = useMarketHistory(contextMints(event), example)
  const context = marketContext(event, assets, history)
  const line = contextLine(event, context)
  const sale = event.kind === 'swap' ? salesOf(record).find((item) => item.event.id === event.id) : undefined
  const sold = assets.find((asset) => asset.mint === sale?.mint)?.symbol ?? 'tokens'
  // CoinGecko's fear and greed reading for the day of the transaction.
  const mood = useMood(!example).data?.[event.time.slice(0, 10)]
  // The price this event happened at is worth an alert once the market has moved away from it.
  const back = context
    .filter((row) => row.now !== undefined && Math.abs(row.change ?? 0) >= 0.5)
    .sort((a, b) => Math.abs(b.change!) - Math.abs(a.change!))[0]
  const route = event.kind === 'swap' && event.movements.length > 2
  const unresolved = route && netMovements(event).length > 2
  const explorer = event.signature && `https://explorer.solana.com/tx/${event.signature}`
  const exact = event.movements.some(
    (m) => m.amount && compactNumber(m.amount) !== m.amount.replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1'),
  )
  return (
    <>
      <View style={styles.hero}>
        <EventGlyph event={event} assets={assets} size={64} />
        <Text style={ui.label}>
          {[example ? 'SAMPLE' : null, kinds[event.kind].toUpperCase(), event.venue?.toUpperCase()]
            .filter(Boolean)
            .join('  ·  ')}
        </Text>
        <Text style={styles.title} adjustsFontSizeToFit numberOfLines={2}>
          {unresolved ? eventHeading(event, assets) : eventAmount(event, assets)}
        </Text>
        <Text style={ui.muted}>{timeLabel(event.time)}</Text>
      </View>

      <View>
        {route && <Text style={ui.label}>SWAPPED IN {event.movements.length / 2} STEPS</Text>}
        {event.movements.map((movement, i) => {
          const asset = assets.find((item) => item.mint === movement.mint)
          const incoming = movement.direction === 'in'
          const symbol = asset?.symbol ?? shortAddress(movement.mint)
          return (
            <Row
              key={i}
              title={`${incoming ? 'Received' : event.kind === 'stake' ? 'Staked' : 'Sent'} ${symbol}`}
              caption={asset && asset.name !== symbol ? asset.name : undefined}
              right={
                <Text style={[styles.amount, incoming && { color: colors.mint }]}>
                  {movement.amount == null ? '—' : (incoming ? '+' : '−') + compactNumber(movement.amount)}
                </Text>
              }
              trailing={asset ? 'next' : 'copy'}
              onPress={() => (asset ? openAsset(asset) : copy(movement.mint))}
              onLongPress={() => copy(movement.mint)}
            >
              <TokenIcon asset={asset ?? { mint: movement.mint }} size={40} />
            </Row>
          )
        })}
        {exact && (
          <Text selectable style={[ui.muted, styles.exact]}>
            Exact amounts ·{' '}
            {event.movements
              .map((m) =>
                [m.amount ?? '—', assets.find((a) => a.mint === m.mint)?.symbol ?? shortAddress(m.mint)].join(' '),
              )
              .join(' / ')}
          </Text>
        )}
      </View>

      {sale && (
        <View style={styles.outcome}>
          <Text
            style={[
              styles.verdict,
              {
                color: Math.abs(sale.profitUsd) < 0.01 ? colors.ink : sale.profitUsd > 0 ? colors.mint : colors.orange,
              },
            ]}
          >
            {madeOrLost(who, sale.profitUsd)} on this one
          </Text>
          <Text style={ui.muted}>
            {cents(sale.costUsd)} in, {cents(sale.receivedUsd)} out on {sold}, before fees.
          </Text>
        </View>
      )}

      {back && (
        <Button
          kind="outline"
          icon="alert"
          label={`Alert me when ${back.asset.symbol} is back at ${usd(back.then)}`}
          onPress={() =>
            openAlert(back.asset, {
              target: back.then,
              reason: `${dateLabel(event.time)} ${noun[event.kind]} price`,
            })
          }
        />
      )}
      {context.length > 0 && (
        <View>
          <Text style={ui.section}>Then and now</Text>
          {line && <Text style={ui.muted}>{line}</Text>}
          {context.map(({ asset, then, now, change, traded, value }) => (
            <Row
              key={asset.mint}
              title={`${asset.symbol} at ${usd(then)}`}
              caption={[
                value === undefined ? null : `Worth ${usdValue(value)}`,
                traded ? 'swap price' : 'that day’s close',
              ]
                .filter(Boolean)
                .join(' · ')}
              onPress={() => openAsset(asset)}
              right={
                now === undefined ? undefined : (
                  <View style={styles.now}>
                    <Text style={styles.amount}>{usd(now)}</Text>
                    {change !== undefined && (
                      <Text
                        style={[
                          styles.change,
                          { color: Math.abs(change) < 0.05 ? colors.mute : change < 0 ? colors.orange : colors.mint },
                        ]}
                      >
                        {percentLabel(change)}
                      </Text>
                    )}
                  </View>
                )
              }
            >
              <TokenIcon asset={asset} size={40} />
            </Row>
          ))}
          <Credit />
        </View>
      )}

      {!context.length && (mood || sale || event.tradeValueUsd !== undefined) && <Credit />}
      <View>
        <Text style={ui.section}>Details</Text>
        {event.venue && <Detail label="App" value={event.venue} />}
        {mood && (
          <Detail
            label="Market mood that day"
            value={`${mood.label.replaceAll('_', ' ').replace(/^./, (first) => first.toUpperCase())}, ${Math.round(mood.value)} of 100`}
          />
        )}
        {event.tradeValueUsd !== undefined && (
          <Detail label="Worth at the time" value={usdValue(event.tradeValueUsd)} />
        )}
        <Detail label="Wallet" value={wallet} copyValue={walletAddress} />
        <Detail label="Network" value={example ? 'Solana · Sample' : 'Solana Mainnet'} />
        {event.signature && (
          <Detail label="Signature" value={shortAddress(event.signature)} copyValue={event.signature} />
        )}
      </View>

      <View style={styles.actions}>
        {explorer && (
          <>
            <Button
              kind="outline"
              icon="open"
              label="Explorer"
              style={styles.action}
              onPress={() => void Linking.openURL(explorer)}
            />
            <Button
              kind="outline"
              icon="share"
              label="Share"
              style={styles.action}
              onPress={() =>
                void Share.share({
                  message: `${eventHeading(event, assets)} · ${timeLabel(event.time)}\n${explorer}`,
                }).catch(() => undefined)
              }
            />
          </>
        )}
      </View>
      <Button icon="record" label="Show on record" onPress={showOnRecord} />
    </>
  )
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: 12, paddingTop: 14, paddingBottom: 18 },
  title: { color: colors.ink, fontSize: 34, letterSpacing: -1.4, fontWeight: '500', textAlign: 'center' },
  amount: { color: colors.ink, fontSize: 15, fontVariant: ['tabular-nums'], textAlign: 'right' },
  change: { fontSize: 13, fontVariant: ['tabular-nums'], textAlign: 'right' },
  now: { alignItems: 'flex-end', gap: 1 },
  exact: { paddingTop: 10 },
  outcome: { gap: 3 },
  verdict: { fontSize: 24, fontWeight: '500', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  detail: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  detailLabel: { flex: 1, color: colors.mute, fontSize: 15 },
  detailValue: { color: colors.ink, fontSize: 15, fontWeight: '500', maxWidth: '62%' },
  actions: { flexDirection: 'row', gap: 9, marginTop: 6 },
  action: { flex: 1 },
})
