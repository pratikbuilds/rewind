import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import {
  cents,
  compactNumber,
  eventsWith,
  holdingSlices,
  percentLabel,
  plural,
  sellable,
  shortAddress,
  usesPerps,
  type Asset,
  type Holding,
  type Seeker,
  type Slice,
  type WalletEvent,
} from '@/shared/rewind-model'
import { useHoldings } from './data/queries'
import { AssetRow, colors, Credit, Row, TokenIcon, ui } from './ui'

// One colour per named slice, always in this order. The last is for "others".
const hues = ['#C9B6FF', '#F4A27A', '#74ECC7', '#6FA8FF', '#F2DD7A']
const otherHue = '#5C5C66'
const hue = (slice: Slice, index: number) => (slice.holding ? hues[index] : otherHue)

const size = 168
const stroke = 20
const radius = (size - stroke) / 2
const around = 2 * Math.PI * radius
// The background shows through between slices, so two never run together.
const gap = 3

// A ring of what the wallet holds, by value, with the total in the middle.
function Ring({ slices, total }: { slices: Slice[]; total: number }) {
  return (
    <View
      style={styles.ring}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Holdings worth ${cents(total)}. ${slices.map((slice) => `${slice.label} ${Math.round(slice.share * 100)}%`).join(', ')}`}
    >
      <Svg width={size} height={size}>
        {slices.map((slice, index) => {
          const length = slice.share * around
          const offset = slices.slice(0, index).reduce((sum, before) => sum + before.share, 0) * around
          return (
            <Circle
              key={slice.key}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={hue(slice, index)}
              strokeWidth={stroke}
              strokeDasharray={`${Math.max(length - (slices.length > 1 ? gap : 0), 0.5)} ${around}`}
              strokeDashoffset={-offset}
              // Start at twelve o'clock and run clockwise, largest first.
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          )
        })}
      </Svg>
      <View style={styles.middle} pointerEvents="none">
        <Text style={styles.total} adjustsFontSizeToFit numberOfLines={1}>
          {cents(total)}
        </Text>
        <Text style={ui.muted}>held now</Text>
      </View>
    </View>
  )
}

const asAsset = (holding: Holding, assets: Asset[]): Asset => ({
  ...(assets.find((asset) => asset.mint === holding.mint) ?? {
    mint: holding.mint,
    symbol: holding.symbol,
    name: holding.name,
    image: holding.image,
    liquidityUsd: holding.liquidityUsd,
  }),
  priceUsd: holding.priceUsd,
})

function HoldingRow({
  holding,
  assets,
  open,
  stuck,
}: {
  holding: Holding
  assets: Asset[]
  open: (asset: Asset) => void
  // Its price means little, so the row says which token it is instead. Many copy a known one's name.
  stuck?: boolean
}) {
  const asset = asAsset(holding, assets)
  const change = holding.change24hPercent
  return (
    <Row
      title={asset.symbol}
      caption={`${compactNumber(holding.balance)} ${asset.symbol}${stuck ? ` · ${shortAddress(holding.mint)}` : change === undefined ? '' : ` · ${percentLabel(change)} today`}`}
      right={stuck || holding.valueUsd === undefined ? undefined : cents(holding.valueUsd)}
      onPress={() => open(asset)}
    >
      <TokenIcon asset={asset} />
    </Row>
  )
}

// The Assets tab: what the wallet holds now, then everything else on the record.
export function Assets({
  assets,
  events,
  wallet,
  address,
  example,
  seeker,
  observedAt,
  openAsset,
}: {
  assets: Asset[]
  events: WalletEvent[]
  wallet: string
  address?: string
  example: boolean
  seeker?: Seeker
  observedAt?: string
  openAsset: (asset: Asset) => void
}) {
  const { data, isPending, isError, refetch } = useHoldings({ address, example })
  const holdings = data?.holdings ?? []
  const slices = holdingSlices(holdings)
  const total = slices.reduce((sum, slice) => sum + slice.valueUsd, 0)
  const stocks = holdings.filter((holding) => holding.stock)
  const tokens = holdings.filter((holding) => !holding.stock && sellable(holding))
  const stuck = holdings.filter((holding) => !sellable(holding))
  const held = new Set(holdings.map((holding) => holding.mint))
  const past = assets.filter((asset) => !held.has(asset.mint))
  const stockValue = stocks.reduce((sum, holding) => sum + (holding.valueUsd ?? 0), 0)

  return (
    <>
      <Text style={ui.muted}>
        {wallet} · {example ? 'Sample holdings' : 'Prices in USD'}
      </Text>

      {(assets.length > 0 || holdings.length > 0) && <Credit observedAt={data?.observedAt ?? observedAt} />}
      {isPending && (example || address) && <ActivityIndicator color={colors.lav} style={styles.wait} />}
      {isError && (
        <Pressable accessibilityRole="button" onPress={() => void refetch()}>
          <Text style={ui.muted}>Couldn’t load the balance. Tap to try again.</Text>
        </Pressable>
      )}
      {usesPerps(events) && <Text style={ui.muted}>Money in perps isn’t counted here.</Text>}
      {data && !holdings.length && <Text style={ui.muted}>This wallet is empty right now.</Text>}

      {slices.length > 0 && (
        <View style={styles.breakdown}>
          <Ring slices={slices} total={total} />
          <View style={styles.legend}>
            {slices.map((slice, index) => (
              <Pressable
                key={slice.key}
                style={styles.key}
                disabled={!slice.holding}
                accessibilityRole={slice.holding ? 'button' : undefined}
                accessibilityLabel={`${slice.label}, ${Math.round(slice.share * 100)}%, ${cents(slice.valueUsd)}`}
                onPress={() => slice.holding && openAsset(asAsset(slice.holding, assets))}
              >
                <View style={[styles.dot, { backgroundColor: hue(slice, index) }]} />
                <Text style={styles.name} numberOfLines={1}>
                  {slice.label}
                </Text>
                <Text style={styles.share}>{slice.share < 0.01 ? '<1' : Math.round(slice.share * 100)}%</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {seeker && (!!seeker.genesisTokens?.length || !!seeker.domain || !!seeker.stake?.skr) && (
        <View>
          <Text style={ui.section}>Seeker</Text>
          {!!seeker.genesisTokens?.length && (
            <Row
              title="Genesis pressing"
              caption={`Holds a Seeker Genesis Token${seeker.domain ? ` · ${seeker.domain}` : ''}`}
              icon="record"
              trailing={null}
            />
          )}
          {!seeker.genesisTokens?.length && seeker.domain && (
            <Row title={seeker.domain} caption=".skr name" icon="record" trailing={null} />
          )}
          {!!seeker.stake?.skr && (
            <Row
              title={`${compactNumber(seeker.stake.skr)} SKR staked`}
              caption={
                [
                  seeker.stake.rewardsSkr >= 0.01 ? `${compactNumber(seeker.stake.rewardsSkr)} SKR earned` : null,
                  seeker.stake.guardians > 1 ? `${seeker.stake.guardians} guardians` : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Staked with a guardian'
              }
              right={seeker.skrPriceUsd === undefined ? undefined : cents(seeker.stake.skr * seeker.skrPriceUsd)}
              icon="stake"
              trailing={null}
            />
          )}
        </View>
      )}

      {stocks.length > 0 && (
        <View>
          <Text style={ui.section}>Tokenized stocks</Text>
          <Text style={ui.muted}>
            {cents(stockValue)}
            {total > 0
              ? ` · ${stockValue / total < 0.01 ? 'under 1' : Math.round((stockValue / total) * 100)}% of holdings`
              : ''}
          </Text>
          {stocks.map((holding) => (
            <HoldingRow key={holding.mint} holding={holding} assets={assets} open={openAsset} />
          ))}
        </View>
      )}

      {tokens.length > 0 && (
        <View>
          <Text style={ui.section}>{stocks.length ? 'Tokens' : 'Holdings'}</Text>
          {tokens.map((holding) => (
            <HoldingRow key={holding.mint} holding={holding} assets={assets} open={openAsset} />
          ))}
        </View>
      )}

      {stuck.length > 0 && (
        <View>
          <Text style={ui.section}>Hard to sell</Text>
          <Text style={ui.muted}>Under $1,000 left in their pools, so they don’t count towards the total.</Text>
          {stuck.map((holding) => (
            <HoldingRow key={holding.mint} holding={holding} assets={assets} open={openAsset} stuck />
          ))}
        </View>
      )}

      {past.length > 0 && (
        <View>
          <Text style={ui.section}>{holdings.length ? 'No longer held' : 'Seen in this wallet'}</Text>
          {past.map((asset) => (
            <AssetRow
              key={asset.mint}
              asset={asset}
              caption={plural(eventsWith(events, asset.mint).length, 'move')}
              onPress={() => openAsset(asset)}
            />
          ))}
        </View>
      )}

      {!assets.length && !holdings.length && !isPending && !isError && (
        <Text style={ui.muted}>No assets here yet.</Text>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  wait: { marginVertical: 24 },
  breakdown: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingVertical: 18 },
  ring: { width: size, height: size, alignItems: 'center', justifyContent: 'center' },
  middle: { position: 'absolute', alignItems: 'center', width: size - stroke * 2 - 16 },
  total: { color: colors.ink, fontSize: 22, fontWeight: '600', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  legend: { flex: 1, gap: 2 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 30 },
  dot: { width: 10, height: 10, borderRadius: 3 },
  name: { flex: 1, color: colors.ink, fontSize: 15 },
  share: { color: colors.mute, fontSize: 15, fontVariant: ['tabular-nums'] },
})
