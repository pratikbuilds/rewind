import { useState, type ComponentProps, type ReactNode } from 'react'
import { Linking, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import Clipboard from '@react-native-clipboard/clipboard'
import { Image } from 'expo-image'
import { SymbolView } from 'expo-symbols'
import { apiUrl } from './data/api'
import { tick } from './haptics'
import { RecordMark } from './record/RecordFace'
import type { Asset, WalletEvent } from '@/shared/rewind-model'
import {
  dateLabel,
  eventHeading,
  eventAmount,
  compactNumber,
  netMovements,
  shortAddress,
  usd,
  usdValue,
} from '@/shared/rewind-model'

export const colors = {
  background: '#101012',
  panel: '#202023',
  line: '#29292D',
  ink: '#F7F6F2',
  mute: '#A2A1AA',
  lav: '#C9B6FF',
  mint: '#74ECC7',
  orange: '#F4B493',
  error: '#FFB8B8',
}

const symbols = {
  back: 'arrow_back',
  settings: 'settings',
  calendar: 'calendar_month',
  record: 'album',
  wallet: 'account_balance_wallet',
  next: 'chevron_right',
  prev: 'chevron_left',
  down: 'keyboard_arrow_down',
  search: 'search',
  play: 'play_arrow',
  close: 'close',
  market: 'monitoring',
  replay: 'graphic_eq',
  digest: 'date_range',
  alert: 'notifications',
  add: 'add',
  rise: 'trending_up',
  fall: 'trending_down',
  swap: 'swap_horiz',
  receive: 'south_west',
  send: 'north_east',
  stake: 'layers',
  copy: 'content_copy',
  paste: 'content_paste',
  share: 'share',
  pause: 'pause',
  check: 'check',
  open: 'open_in_new',
  history: 'history',
  previous: 'skip_previous',
  forward: 'skip_next',
  refresh: 'refresh',
} satisfies Record<string, NonNullable<Extract<ComponentProps<typeof SymbolView>['name'], object>['android']>>

export function Icon({
  name,
  color = colors.ink,
  size = 22,
}: {
  name: keyof typeof symbols
  color?: string
  size?: number
}) {
  const fallback = <Text style={{ width: size, color, textAlign: 'center', fontSize: size - 3 }}>•</Text>
  return (
    <SymbolView
      name={{ android: symbols[name], web: symbols[name] }}
      tintColor={color}
      size={size}
      fallback={fallback}
    />
  )
}

// Android confirms a copy with its own clipboard preview, so a tick is enough.
export function copy(value: string) {
  Clipboard.setString(value)
  tick()
}

export function Button({
  label,
  onPress,
  kind = 'fill',
  icon,
  disabled,
  style,
}: {
  label: string
  onPress: () => void
  kind?: 'fill' | 'outline' | 'quiet'
  icon?: keyof typeof symbols
  disabled?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const fill = kind === 'fill'
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[kind], style, (pressed || disabled) && styles.subdued]}
    >
      {icon && <Icon name={icon} color={fill ? colors.background : colors.ink} size={19} />}
      <Text style={[styles.buttonLabel, fill && styles.darkText]}>{label}</Text>
    </Pressable>
  )
}

export function PixelAvatar({ seed, size = 28 }: { seed: string; size?: number }) {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        backgroundColor: colors.lav,
        borderRadius: 7,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <RecordMark seed={seed} size={size * 0.68} />
    </View>
  )
}

export function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  )
}

export function Row({
  title,
  caption,
  icon,
  onPress,
  onLongPress,
  trailing = 'next',
  right,
  children,
}: {
  title: string
  caption?: string
  icon?: keyof typeof symbols
  // Leave out, with a null trailing, for a row that leads nowhere.
  onPress?: () => void
  onLongPress?: () => void
  trailing?: keyof typeof symbols | null
  right?: ReactNode
  children?: ReactNode
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress && !onLongPress}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, pressed && styles.subdued]}
    >
      {children ??
        (icon && (
          <View style={styles.tile}>
            <Icon
              name={icon}
              color={icon === 'receive' ? colors.mint : icon === 'send' ? colors.orange : colors.lav}
              size={22}
            />
          </View>
        ))}
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {title}
        </Text>
        {caption && (
          <Text style={styles.muted} numberOfLines={2}>
            {caption}
          </Text>
        )}
      </View>
      {right !== undefined && (
        <View style={styles.rightSide}>
          {typeof right === 'string' ? <Text style={styles.right}>{right}</Text> : right}
        </View>
      )}
      {trailing && <Icon name={trailing} color={colors.mute} size={17} />}
    </Pressable>
  )
}

const kindTint = { swap: colors.lav, receive: colors.mint, send: colors.orange, stake: colors.lav }

// The tokens are the subject of a moment. A swap shows what left behind what
// arrived, and a single movement carries its direction as a corner badge.
export function EventGlyph({ event, assets, size = 40 }: { event: WalletEvent; assets: Asset[]; size?: number }) {
  const find = (mint?: string) => (mint ? (assets.find((a) => a.mint === mint) ?? { mint }) : undefined)
  const { kind } = event
  const movements = netMovements(event)
  const mints = new Set(movements.map((m) => m.mint))
  const outgoing = find(movements.find((m) => m.direction === 'out')?.mint)
  const incoming = find(movements.find((m) => m.direction === 'in')?.mint)
  if (kind === 'swap' && movements.length === 2 && outgoing && incoming) {
    const token = size * 0.68
    return (
      <View style={{ width: size, height: size }}>
        <TokenIcon asset={outgoing} size={token} />
        <View style={[styles.ring, { right: -2, bottom: -2, borderRadius: token }]}>
          <TokenIcon asset={incoming} size={token} />
        </View>
      </View>
    )
  }
  const only = mints.size === 1 ? (incoming ?? outgoing) : undefined
  if (!only) {
    return (
      <View style={[styles.tile, { width: size, height: size, borderRadius: size / 2 }]}>
        <Icon name={kind} color={kindTint[kind]} size={size * 0.55} />
      </View>
    )
  }
  const badge = Math.max(17, size * 0.46)
  return (
    <View style={{ width: size, height: size }}>
      <TokenIcon asset={only} size={size} />
      <View
        style={[styles.ring, styles.badge, { width: badge, height: badge, borderRadius: badge, right: -3, bottom: -3 }]}
      >
        <Icon name={kind === 'swap' ? 'swap' : kind} color={kindTint[kind]} size={badge * 0.68} />
      </View>
    </View>
  )
}

export function EventRow({
  event,
  assets,
  onPress,
  onLongPress,
}: {
  event: WalletEvent
  assets: Asset[]
  onPress: () => void
  onLongPress?: () => void
}) {
  const movements = netMovements(event)
  const single = movements.length === 1 ? movements[0] : undefined
  const amount =
    single?.amount != null ? (single.direction === 'in' ? '+' : '−') + compactNumber(single.amount) : undefined
  return (
    <Row
      title={eventHeading(event, assets)}
      onPress={onPress}
      onLongPress={onLongPress ?? (event.signature ? () => copy(event.signature!) : undefined)}
      caption={[
        dateLabel(event.time),
        event.venue,
        !single && movements.length === 2 ? eventAmount(event, assets) : null,
      ]
        .filter(Boolean)
        .join(' · ')}
      right={
        amount ? (
          <Text style={[styles.right, { color: single?.direction === 'in' ? colors.mint : colors.ink }]}>{amount}</Text>
        ) : event.tradeValueUsd !== undefined ? (
          usdValue(event.tradeValueUsd)
        ) : undefined
      }
    >
      <EventGlyph event={event} assets={assets} />
    </Row>
  )
}

// Busy wallets can hold thousands of events in a month. Rows mount in pages
// so opening a list stays quick.
export function EventList({
  events,
  assets,
  onOpen,
  page = 40,
}: {
  events: WalletEvent[]
  assets: Asset[]
  onOpen: (event: WalletEvent) => void
  page?: number
}) {
  const [shown, setShown] = useState(page)
  return (
    <>
      {events.slice(0, shown).map((event) => (
        <EventRow key={event.id} event={event} assets={assets} onPress={() => onOpen(event)} />
      ))}
      {events.length > shown && (
        <Button
          kind="quiet"
          label={`Show ${Math.min(page, events.length - shown)} more of ${compactNumber(events.length - shown)}`}
          onPress={() => setShown(shown + page)}
        />
      )}
    </>
  )
}

// The sample's tokens ship with the app so the example reads correctly offline.
const bundled: Record<string, number> = {
  So11111111111111111111111111111111111111112: require('../../assets/images/tokens/sol.png'),
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: require('../../assets/images/tokens/jup.png'),
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: require('../../assets/images/tokens/usdc.png'),
}
const tints = [colors.lav, colors.orange, colors.mint, '#AAC9FF']

// CoinGecko artwork over a lettered tile. The tile stays visible while the
// image loads and whenever a token has no verified image.
export function TokenIcon({
  asset,
  size = 42,
}: {
  asset: Pick<Asset, 'mint'> & Partial<Pick<Asset, 'symbol' | 'image'>>
  size?: number
}) {
  const tint = tints[asset.mint.charCodeAt(0) % tints.length]
  const remote = asset.image ? apiUrl(asset.image) : undefined
  const source = bundled[asset.mint] ?? (remote ? { uri: remote } : undefined)
  // Logos with transparency sit on a dark disc, but only once they arrive,
  // so a missing image leaves the lettered tile showing.
  const [loaded, setLoaded] = useState<string>()
  return (
    <View
      style={[styles.assetIcon, { width: size, height: size, borderRadius: size / 2, backgroundColor: tint + '24' }]}
    >
      <Text allowFontScaling={false} style={{ color: tint, fontSize: size * 0.43, fontWeight: '600' }}>
        {(asset.symbol ?? shortAddress(asset.mint)).slice(0, 1).toUpperCase()}
      </Text>
      {source !== undefined && (
        <Image
          source={source}
          recyclingKey={asset.mint}
          cachePolicy="memory-disk"
          onLoad={() => setLoaded(asset.mint)}
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: size / 2 },
            loaded === asset.mint && { backgroundColor: colors.panel },
          ]}
        />
      )}
    </View>
  )
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => [styles.chip, selected && styles.chipOn, pressed && styles.subdued]}
    >
      <Text style={[styles.chipLabel, selected && styles.darkText]}>{label}</Text>
    </Pressable>
  )
}

export function AssetRow({ asset, caption, onPress }: { asset: Asset; caption?: string; onPress: () => void }) {
  return (
    <Row
      title={asset.symbol}
      caption={[asset.name === asset.symbol ? null : asset.name, caption].filter(Boolean).join(' · ') || undefined}
      right={asset.priceUsd === undefined ? undefined : usd(asset.priceUsd)}
      onPress={onPress}
      onLongPress={() => copy(asset.mint)}
    >
      <TokenIcon asset={asset} />
    </Row>
  )
}

export function Credit({ observedAt }: { observedAt?: string }) {
  const time = observedAt && new Date(observedAt)
  return (
    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL('https://www.coingecko.com/en/api')}>
      <Text style={styles.credit}>
        Data by CoinGecko API{time ? ` · ${dateLabel(observedAt)}, ${time.toISOString().slice(11, 16)} UTC` : ''}
      </Text>
    </Pressable>
  )
}

export const ui = StyleSheet.create({
  heading: { color: colors.ink, fontWeight: '500', fontSize: 29, letterSpacing: -1.2 },
  text: { color: colors.ink, fontSize: 15 },
  muted: { color: colors.mute, fontSize: 14, lineHeight: 20 },
  section: { color: colors.ink, fontSize: 17, fontWeight: '600', marginTop: 14, marginBottom: 4 },
  label: { color: colors.lav, fontSize: 12, fontWeight: '700', letterSpacing: 0.9 },
})

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  buttonLabel: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    letterSpacing: -0.35,
    color: colors.ink,
    textAlign: 'center',
    flexShrink: 1,
  },
  fill: { backgroundColor: colors.ink },
  outline: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  quiet: { backgroundColor: 'transparent' },
  darkText: { color: colors.background },
  subdued: { opacity: 0.55 },
  metric: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    gap: 16,
    borderColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  metricLabel: { flex: 1, fontSize: 15, color: colors.mute },
  metricValue: {
    maxWidth: '60%',
    fontSize: 16,
    textAlign: 'right',
    fontWeight: '500',
    color: colors.ink,
    fontVariant: ['tabular-nums'],
  },
  row: {
    minHeight: 69,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    paddingVertical: 10,
  },
  tile: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.panel,
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { color: colors.ink, fontSize: 16, fontWeight: '500', letterSpacing: -0.35 },
  muted: { color: colors.mute, fontSize: 13, lineHeight: 17 },
  // Keeps room for the title, whatever the number.
  rightSide: { maxWidth: '42%', flexShrink: 0, alignItems: 'flex-end' },
  right: { color: colors.ink, fontSize: 15, fontVariant: ['tabular-nums'], textAlign: 'right' },
  ring: { position: 'absolute', borderWidth: 2, borderColor: colors.background },
  badge: { backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  chip: {
    minHeight: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipLabel: { color: colors.ink, fontSize: 14, fontWeight: '500' },
  assetIcon: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  credit: { color: colors.mute, textDecorationLine: 'underline', fontSize: 11, paddingVertical: 8 },
})
