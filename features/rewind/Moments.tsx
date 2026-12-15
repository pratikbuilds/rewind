import { StyleSheet, Text, View } from 'react-native'
import {
  bestAndWorstSales,
  graveyard,
  moodCalls,
  percentSize,
  plural,
  shortAddress,
  compactNumber,
  dateLabel,
  eventHeading,
  kinds,
  movementLabel,
  cents,
  salesOf,
  madeOrLost,
  signedCents,
  thousands,
  type Sale,
  type ActivityKind,
  type Asset,
  type MoodSide,
  type WalletEvent,
} from '@/shared/rewind-model'
import { useMood } from './data/queries'
import { colors, Credit, EventGlyph, Icon, Row, ui } from './ui'

type MomentsProps = {
  events: WalletEvent[]
  // Every event on the record, for what only the whole record can say.
  record: WalletEvent[]
  example: boolean
  // Only the latest moves are in, so nothing can be added up yet.
  counting: boolean
  // Only part of the month could be read.
  cut: boolean
  // "You" for the person's own wallet, and otherwise the wallet's name.
  who: string
  assets: Asset[]
  openEvent: (event: WalletEvent) => void
  openSummary: () => void
  openDigest: () => void
  openWidgets: () => void
  digestCaption?: string
}

// One and many of each kind of move.
const did: Record<ActivityKind, [string, string]> = {
  swap: ['swap', 'swaps'],
  receive: ['received', 'received'],
  send: ['sent', 'sent'],
  stake: ['staked', 'staked'],
}

type Moment = { title: string; caption: string; event: WalletEvent }

function describe(event: WalletEvent, assets: Asset[]): Moment {
  const { kind, movements, venue, time } = event
  const caption = [venue, dateLabel(time)].filter(Boolean).join(' · ')
  if (kind === 'swap') return { event, title: eventHeading(event, assets), caption }
  if (movements.length !== 1) {
    const title = movements.length ? `${kinds[kind]} ${movements.length} tokens` : kinds[kind]
    return { event, title, caption }
  }

  const value = movementLabel(movements[0], assets)
  const title = kind === 'stake' ? `${value} staked` : `${kinds[kind]} ${value}`
  return { event, title, caption }
}

// Strangers send specks of tokens to get seen. They stay in Activity, but aren't a moment.
const dust = ({ kind, movements }: WalletEvent, assets: Asset[]) =>
  kind === 'receive' &&
  movements.every(({ mint, amount }) => {
    const price = assets.find((asset) => asset.mint === mint)?.priceUsd
    return price !== undefined && amount !== null && Number(amount) * price < 0.01
  })

function highlights(all: WalletEvent[], assets: Asset[]) {
  const events = all.filter((event) => !dust(event, assets))
  const moments: Moment[] = []
  const venues = new Map<string, WalletEvent[]>()
  for (const event of events) {
    if (event.kind !== 'swap' || !event.venue) continue
    const group = venues.get(event.venue)
    if (group) group.push(event)
    else venues.set(event.venue, [event])
  }
  const [frequent] = [...venues.values()].sort((a, b) => b.length - a.length)
  if (frequent?.length > 1) {
    const [latest] = frequent
    moments.push({
      event: latest,
      title: `${latest.venue} on repeat`,
      caption: `${plural(frequent.length, 'swap')}, last one ${dateLabel(latest.time)}`,
    })
  }

  // Give different activities priority before filling a quiet month with another asset or venue.
  for (const kind of ['swap', 'stake', 'receive', 'send'] as const) {
    if (moments.some(({ event }) => event.kind === kind)) continue
    const latest = events.find((event) => event.kind === kind)
    if (latest) moments.push(describe(latest, assets))
    if (moments.length === 3) return moments
  }
  if (moments.length === 1) {
    const lead = moments[0].event
    const different = events.find((event) =>
      lead.kind === 'swap' && lead.venue
        ? event.venue !== lead.venue
        : event.movements[0]?.mint !== lead.movements[0]?.mint,
    )
    if (different) moments.push(describe(different, assets))
  }
  return moments
}

// What one sale made or lost against what its tokens cost.
function SaleRow({ sale, assets, onPress }: { sale: Sale; assets: Asset[]; onPress: () => void }) {
  const { event, mint, costUsd, receivedUsd, profitUsd } = sale
  const symbol = assets.find((asset) => asset.mint === mint)?.symbol ?? shortAddress(mint)
  return (
    <Row
      title={`${profitUsd > 0 ? 'Best' : 'Worst'} exit · ${symbol}`}
      caption={`${dateLabel(event.time)} · ${cents(costUsd)} in, ${cents(receivedUsd)} out`}
      right={
        <Text style={[styles.gain, { color: profitUsd > 0 ? colors.mint : colors.orange }]}>
          {signedCents(profitUsd)}
        </Text>
      }
      onPress={onPress}
    >
      <EventGlyph event={event} assets={assets} size={34} />
    </Row>
  )
}

// What the whole record says about how this wallet trades. Each line states
// what it counted, and stays silent when there is too little to say.
function LookingBack({ record, assets, example }: { record: WalletEvent[]; assets: Asset[]; example: boolean }) {
  const grave = graveyard(record, assets)
  const mood = useMood(!example && record.length > 0).data
  const moods = mood && moodCalls(record, assets, mood)
  if (!grave?.dead.length && !moods) return null
  const aged = ({ label, buys, percent }: MoodSide) =>
    `${label.replace(/^./, (first) => first.toUpperCase())}: ${plural(buys, 'buy')}, ${percent >= 0 ? 'up' : 'down'} ${percentSize(percent)}.`
  return (
    <View>
      <Text style={ui.section}>Looking back</Text>
      {grave && grave.dead.length > 0 && (
        <Row
          title={`${thousands(grave.dead.length)} of ${plural(grave.bought, 'bag')} ${grave.dead.length === 1 ? 'is' : 'are'} basically dead`}
          caption={`Under $1,000 left in ${grave.dead.length === 1 ? 'its' : 'their'} pools.${
            grave.putInUsd !== undefined && grave.tookOutUsd !== undefined
              ? ` ${cents(grave.putInUsd)} in, ${cents(grave.tookOutUsd)} out.`
              : ''
          }${grave.unknown ? ` Couldn’t check ${thousands(grave.unknown)}.` : ''}`}
          icon="history"
          trailing={null}
        />
      )}
      {moods && (
        <Row
          title="Mood check"
          caption={[moods.fearful, moods.calm].map(aged).join(' ')}
          icon="market"
          trailing={null}
        />
      )}
    </View>
  )
}

export function Moments({
  events,
  record,
  example,
  counting,
  cut,
  who,
  assets,
  openEvent,
  openSummary,
  openDigest,
  openWidgets,
  digestCaption,
}: MomentsProps) {
  if (counting)
    return (
      <>
        <View style={styles.insight}>
          <Text style={[styles.made, { color: colors.ink }]}>Adding it all up…</Text>
          <Text style={styles.method}>Busy wallet. Here are the latest moves for now.</Text>
        </View>
        <Credit />
        {events.slice(0, 6).map((event) => {
          const { title, caption } = describe(event, assets)
          return (
            <Row key={event.id} title={title} caption={caption} onPress={() => openEvent(event)}>
              <EventGlyph event={event} assets={assets} size={34} />
            </Row>
          )
        })}
      </>
    )

  const days = new Set(events.map(({ time }) => time.slice(0, 10))).size
  const tokens = new Set(events.flatMap(({ movements }) => movements.map(({ mint }) => mint))).size
  // Costs come from the whole record, since a token sold this month may have been bought in an earlier one.
  const inMonth = new Set(events.map(({ id }) => id))
  const sales = salesOf(record).filter((sale) => inMonth.has(sale.event.id))
  const profit = sales.reduce((sum, sale) => sum + sale.profitUsd, 0)
  const { best, worst } = bestAndWorstSales(sales)

  // What the month was made of, busiest first.
  const mix = (Object.keys(did) as ActivityKind[])
    .map((kind) => ({ kind, count: events.filter((event) => event.kind === kind).length }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count)
    .map(({ kind, count }) => `${thousands(count)} ${did[kind][count === 1 ? 0 : 1]}`)

  return (
    <>
      {events.length > 0 ? (
        <View style={styles.insight}>
          <Text style={[styles.made, { color: colors.ink }]}>
            {cut
              ? `${thousands(events.length)}+ moves`
              : `${plural(events.length, 'move')} over ${plural(days, 'day')}`}
          </Text>
          <Text style={styles.method}>{mix.join(' · ')}</Text>
          {cut && <Text style={styles.method}>Very busy wallet, so this is only part of the month.</Text>}
        </View>
      ) : (
        <Text style={styles.empty}>Nothing happened this month.</Text>
      )}
      {digestCaption !== undefined && (
        <Row title="Past 7 days" caption={digestCaption} onPress={openDigest}>
          <View style={styles.glyph}>
            <Icon name="calendar" color={colors.lav} size={23} />
          </View>
        </Row>
      )}
      {events.length > 0 && (
        <Row
          title="The whole month"
          caption={`Day by day, across ${compactNumber(tokens)} ${tokens === 1 ? 'token' : 'tokens'}`}
          onPress={openSummary}
        >
          <View style={styles.glyph}>
            <Icon name="replay" size={23} color={colors.lav} />
          </View>
        </Row>
      )}
      {highlights(events, assets).map(({ event, title, caption }) => (
        <Row key={event.id} title={title} caption={caption} onPress={() => openEvent(event)}>
          <EventGlyph event={event} assets={assets} size={34} />
        </Row>
      ))}
      {sales.length > 0 && (
        <>
          <Text style={ui.section}>Sales</Text>
          <Text style={styles.method}>
            <Text style={{ color: Math.abs(profit) < 0.01 ? colors.ink : profit > 0 ? colors.mint : colors.orange }}>
              {madeOrLost(who, profit)}
            </Text>{' '}
            from {plural(sales.length, 'sale')}, before fees
          </Text>
          {best && <SaleRow sale={best} assets={assets} onPress={() => openEvent(best.event)} />}
          {worst && <SaleRow sale={worst} assets={assets} onPress={() => openEvent(worst.event)} />}
        </>
      )}
      {events.length > 0 && <Credit />}
      <LookingBack record={record} assets={assets} example={example} />
      {record.length > 0 && (
        <Row
          title="Home screen widgets"
          caption="Put your record, your alerts or a whale on your home screen."
          icon="add"
          onPress={openWidgets}
        />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  insight: { paddingTop: 14, paddingBottom: 10, gap: 4 },
  made: { fontSize: 24, fontWeight: '600', letterSpacing: -0.7, fontVariant: ['tabular-nums'] },
  method: { fontSize: 13, color: colors.mute, lineHeight: 18 },
  glyph: { width: 34, alignItems: 'center', justifyContent: 'center' },
  gain: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  empty: { paddingVertical: 26, textAlign: 'center', color: colors.mute, fontSize: 14 },
})
