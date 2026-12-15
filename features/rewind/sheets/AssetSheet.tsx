import { useState } from 'react'
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { cents, plural, shortAddress, tradePnl, usd, type Asset, type WalletEvent } from '@/shared/rewind-model'
import { MarketChart } from '../charts'
import { useAlerts } from '../data/alerts'
import { useAssetDetail } from '../data/queries'
import { Button, colors, copy, Credit, EventRow, Icon, Metric, Row, TokenIcon, ui } from '../ui'

type Context = {
  events: WalletEvent[]
  assets: Asset[]
  openEvent: (event: WalletEvent) => void
  openAlert: () => void
  example: boolean
  observedAt?: string
}

// One asset: its price history with this wallet's activity marked, then the
// wallet's events, market figures and the pools where it trades.
export function AssetSheet({
  asset,
  example,
  events,
  assets,
  openEvent,
  openAlert,
  observedAt,
}: Context & { asset: Asset }) {
  const query = useAssetDetail(asset.mint, example)
  const watching = useAlerts().alerts.filter((alert) => alert.mint === asset.mint && !alert.firedAt).length
  const detail = query.data
  const [expand, setExpand] = useState(false)
  const [allPools, setAllPools] = useState(false)
  const related = events.filter((e) => e.movements.some((m) => m.mint === asset.mint))
  const metrics: [string, number | undefined][] = [
    ['Wallet snapshot price', asset.priceUsd],
    ['Market cap', asset.marketCapUsd],
    ['24h volume', asset.volume24hUsd],
    ['Liquidity', asset.liquidityUsd],
    ['Fully diluted value', asset.fdvUsd],
  ]
  const pools = detail?.pools ?? []
  // CoinGecko's wallet P&L is often empty. What it leaves out is worked out from the record's own swaps.
  const own = tradePnl(events, asset.mint, asset.priceUsd, detail ?? undefined)
  const realized = asset.realizedPnlUsd ?? own?.realizedUsd
  const unrealized = asset.unrealizedPnlUsd ?? own?.unrealizedUsd
  const computed =
    (asset.realizedPnlUsd === undefined && own?.realizedUsd !== undefined) ||
    (asset.unrealizedPnlUsd === undefined && own?.unrealizedUsd !== undefined)
  const signed = (value: number) => (value > 0 ? '+' : value < 0 ? '−' : '') + cents(Math.abs(value))
  return (
    <>
      <View style={styles.identity}>
        <TokenIcon asset={asset} size={48} />
        <View style={{ flex: 1 }}>
          <Text style={styles.token}>
            {asset.name === asset.symbol ? asset.symbol : `${asset.name} · ${asset.symbol}`}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Copy ${asset.symbol} mint address`}
            hitSlop={8}
            onPress={() => copy(asset.mint)}
            style={styles.mint}
          >
            <Text style={ui.muted}>
              {example ? 'Market snapshot' : 'Solana'} · {shortAddress(asset.mint)}
            </Text>
            <Icon name="copy" color={colors.mute} size={13} />
          </Pressable>
        </View>
      </View>
      {detail && (detail.candles.length || detail.prices?.length) ? (
        <MarketChart detail={detail} events={related} onOpen={openEvent} />
      ) : (
        <>
          <Text style={ui.heading}>{asset.priceUsd === undefined ? 'Quote unavailable' : usd(asset.priceUsd)}</Text>
          {query.isPending && <ActivityIndicator color={colors.lav} />}
          {query.isError && <Button label="Retry market data" kind="quiet" onPress={() => void query.refetch()} />}
          {detail && <Text style={ui.muted}>Daily chart unavailable for this asset.</Text>}
        </>
      )}
      {(detail || asset.priceUsd !== undefined) && <Credit observedAt={detail?.observedAt ?? observedAt} />}
      <Button
        kind="outline"
        icon="alert"
        label={watching ? `${plural(watching, 'alert')} watching ${asset.symbol}` : `Set an alert on ${asset.symbol}`}
        onPress={openAlert}
      />
      {(related.length > 0 || realized !== undefined || unrealized !== undefined) && (
        <View>
          <Text style={ui.section}>{example ? 'In the sample wallet' : 'In this wallet'}</Text>
          {realized !== undefined && <Metric label="Realized P&L" value={signed(realized)} />}
          {unrealized !== undefined && <Metric label="Unrealized P&L" value={signed(unrealized)} />}
          {own?.averageBuyUsd !== undefined && <Metric label="Average buy price" value={usd(own.averageBuyUsd)} />}
          {computed && (
            <Text style={styles.note}>
              Worked out from the swaps on this record at the prices they traded at. {asset.symbol} held from before, or
              received by transfer, isn’t counted.
            </Text>
          )}
          {related.slice(0, expand ? undefined : 2).map((e) => (
            <EventRow key={e.id} event={e} assets={assets} onPress={() => openEvent(e)} />
          ))}
          {related.length > 2 && (
            <Button
              kind="quiet"
              label={expand ? 'Show less' : 'Show all ' + related.length + ' events'}
              onPress={() => setExpand(!expand)}
            />
          )}
        </View>
      )}
      {metrics.some(([, v]) => v !== undefined) && (
        <View>
          <Text style={ui.section}>Market overview</Text>
          {metrics.map(([label, value]) =>
            value === undefined ? null : <Metric key={label} label={label} value={usd(value)} />,
          )}
          <Credit observedAt={observedAt} />
        </View>
      )}
      {pools.length > 0 && (
        <View>
          <Text style={ui.section}>Liquidity pools</Text>
          <Text style={ui.muted}>Most traded in the past 24 hours. Opens GeckoTerminal.</Text>
          {pools.slice(0, allPools ? undefined : 4).map((pool) => (
            <Row
              key={pool.address}
              title={pool.name}
              caption={[pool.venue, pool.volume24hUsd === undefined ? null : usd(pool.volume24hUsd) + ' volume · 24h']
                .filter(Boolean)
                .join(' · ')}
              right={pool.liquidityUsd === undefined ? undefined : usd(pool.liquidityUsd) + ' TVL'}
              trailing="open"
              onPress={() => void Linking.openURL('https://www.geckoterminal.com/solana/pools/' + pool.address)}
            />
          ))}
          {pools.length > 4 && (
            <Button
              kind="quiet"
              label={allPools ? 'Show fewer pools' : 'Show all ' + pools.length + ' pools'}
              onPress={() => setAllPools(!allPools)}
            />
          )}
          <Credit observedAt={detail?.observedAt} />
        </View>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  token: { fontSize: 20, color: colors.ink, fontWeight: '500', letterSpacing: -0.6 },
  note: { color: colors.mute, fontSize: 12, lineHeight: 17, paddingTop: 8 },
  mint: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start' },
})
