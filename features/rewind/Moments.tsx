import { StyleSheet, Text, View } from 'react-native'
import {
  againstDoingNothing,
  bestAndWorstCalls,
  graveyard,
  moodCalls,
  percentLabel,
  plural,
  compactNumber,
  dateLabel,
  eventHeading,
  kinds,
  movementLabel,
  cents,
  type SwapOutcome,
  type Asset,
  type WalletEvent,
} from '@/shared/rewind-model'
import { useMood } from './data/queries'
import { colors, Credit, EventGlyph, Icon, Row, ui } from './ui'

type MomentsProps = {
  events: WalletEvent[]
  // Every event on the record, for what only the whole record can say.
  record: WalletEvent[]
  example: boolean
  assets: Asset[]
  openEvent: (event: WalletEvent) => void
  openSummary: () => void
  openDigest: () => void
  digestCaption?: string
  partial?: boolean
}

type Moment = { title: string; caption: string; event: WalletEvent }

function describe(event: WalletEvent, assets: Asset[]): Moment {
  const { kind, movements, venue, time } = event
  const caption = [venue, dateLabel(time)].filter(Boolean).join(' · ')
  if (kind === 'swap') return { event, title: eventHeading(event, assets), caption }
  if (movements.length !== 1) {
    const title = movements.length ? `${kinds[kind]} · ${movements.length} transfers` : kinds[kind]
    return { event, title, caption }
  }

  const value = movementLabel(movements[0], assets)
  const title = kind === 'stake' ? `${value} staked` : `${kinds[kind]} ${value}`
  return { event, title, caption }
}

function highlights(events: WalletEvent[], assets: Asset[]) {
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
      caption: `${compactNumber(frequent.length)} swaps · Latest ${dateLabel(latest.time)}`,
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

// The month's one real finding: a swap, and what it is worth today against
// what was given up for it.
function Call({
  outcome,
  assets,
  best,
  onPress,
}: {
  outcome: SwapOutcome
  assets: Asset[]
  best: boolean
  onPress: () => void
}) {
  const { event, gave, got, keptUsd, nowUsd, gainUsd } = outcome
  return (
    <Row
      title={`${best ? 'Best' : 'Worst'} call · ${gave.symbol} → ${got.symbol}`}
      caption={`${dateLabel(event.time)} · Worth ${cents(nowUsd)} now. The ${gave.symbol} would be ${cents(keptUsd)}.`}
      right={
        <View style={styles.result}>
          <Text style={[styles.gain, { color: best ? colors.mint : colors.orange }]}>
            {(gainUsd > 0 ? '+' : '−') + cents(Math.abs(gainUsd))}
          </Text>
          <Text style={styles.percent}>vs hold</Text>
        </View>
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
  const aged = (percent: number) =>
    `${percent >= 0 ? 'up' : 'down'} ${percentLabel(Math.abs(percent)).replace(/^[+−-]/, '')}`
  return (
    <View>
      <Text style={ui.section}>Looking back</Text>
      {grave && grave.dead.length > 0 && (
        <Row
          title={`${grave.dead.length} of ${grave.bought} tokens have thin liquidity`}
          caption={`Under $1,000 left in the pools CoinGecko tracks.${
            grave.putInUsd !== undefined && grave.tookOutUsd !== undefined
              ? ` You put ${cents(grave.putInUsd)} in and took ${cents(grave.tookOutUsd)} out.`
              : ''
          }${grave.unknown ? ` ${grave.unknown} unknown.` : ''}`}
          icon="history"
          trailing={null}
        />
      )}
      {moods && (
        <Row
          title="Your buys by the market’s mood"
          caption={`${plural(moods.fearful.buys, 'buy')} on ${moods.fearful.label} days are ${aged(moods.fearful.percent)}. ${plural(moods.calm.buys, 'buy')} on ${moods.calm.label} days are ${aged(moods.calm.percent)}.`}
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
  assets,
  openEvent,
  openSummary,
  openDigest,
  digestCaption,
  partial,
}: MomentsProps) {
  const days = new Set(events.map(({ time }) => time.slice(0, 10))).size
  const tokens = new Set(events.flatMap(({ movements }) => movements.map(({ mint }) => mint))).size
  const { best, worst } = bestAndWorstCalls(events, assets)
  const hindsight = againstDoingNothing(events, assets)

  return (
    <>
      {hindsight && (
        <View style={styles.insight}>
          <View style={styles.compare}>
            <Text style={styles.question}>Trading vs. holding</Text>
            <Text
              style={[
                styles.delta,
                {
                  color:
                    Math.abs(hindsight.gainUsd) < 1 ? colors.ink : hindsight.gainUsd > 0 ? colors.mint : colors.orange,
                },
              ]}
            >
              {Math.abs(hindsight.gainUsd) < 1
                ? 'About even'
                : (hindsight.gainUsd > 0 ? '+' : '−') + cents(Math.abs(hindsight.gainUsd))}
            </Text>
          </View>
          <Text style={styles.method}>
            {plural(hindsight.swaps, 'swap')} at {example ? 'sample snapshot' : 'current'} prices · Fees excluded
            {partial ? ' · Loaded activity only' : ''}
            {hindsight.skipped ? ' · ' + hindsight.skipped + ' unpriced swaps excluded' : ''}
          </Text>
        </View>
      )}
      {events.length > 0 && <Credit />}
      {best && <Call outcome={best} assets={assets} best onPress={() => openEvent(best.event)} />}
      {worst && <Call outcome={worst} assets={assets} best={false} onPress={() => openEvent(worst.event)} />}
      {digestCaption !== undefined && (
        <Row title="Weekly digest" caption={digestCaption} onPress={openDigest}>
          <View style={styles.glyph}>
            <Icon name="calendar" color={colors.lav} size={23} />
          </View>
        </Row>
      )}
      {highlights(events, assets).map(({ event, title, caption }) => (
        <Row key={event.id} title={title} caption={caption} onPress={() => openEvent(event)}>
          <EventGlyph event={event} assets={assets} size={34} />
        </Row>
      ))}
      {events.length ? (
        <Row
          title="Month summary"
          caption={`${days} active ${days === 1 ? 'day' : 'days'} · ${compactNumber(tokens)} ${tokens === 1 ? 'asset' : 'assets'}`}
          onPress={openSummary}
        >
          <View style={styles.glyph}>
            <Icon name="replay" size={23} color={colors.lav} />
          </View>
        </Row>
      ) : (
        <Text style={styles.empty}>No recorded activity for this month.</Text>
      )}
      <LookingBack record={record} assets={assets} example={example} />
    </>
  )
}

const styles = StyleSheet.create({
  insight: { paddingTop: 14, gap: 4 },
  compare: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  question: { color: colors.ink, fontSize: 18, fontWeight: '500', letterSpacing: -0.4 },
  delta: { fontSize: 22, fontWeight: '600', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  method: { fontSize: 13, color: colors.mute, lineHeight: 18 },
  glyph: { width: 34, alignItems: 'center', justifyContent: 'center' },
  result: { alignItems: 'flex-end', gap: 1 },
  gain: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  percent: { color: colors.mute, fontSize: 13, fontVariant: ['tabular-nums'] },
  empty: { paddingVertical: 26, textAlign: 'center', color: colors.mute, fontSize: 14 },
})
