import { ScrollView, StyleSheet, Text } from 'react-native'
import { dateLabel, thousands, type ActivityKind, type Asset, type WalletEvent } from '@/shared/rewind-model'
import { Button, Chip, Credit, EventList, ui } from './ui'

const labels: Record<ActivityKind, string> = { swap: 'Swaps', receive: 'Received', send: 'Sent', stake: 'Staked' }

type ActivityFeedProps = {
  // The month on the record, newest first.
  events: WalletEvent[]
  assets: Asset[]
  // The day under the needle as YYYY-MM-DD, when one is being read.
  day?: string
  filter?: ActivityKind
  onFilter: (kind?: ActivityKind) => void
  onDay: (day?: number) => void
  openEvent: (event: WalletEvent) => void
}

// The month's events, narrowed to the day under the needle and by kind.
export function ActivityFeed({ events, assets, day, filter, onFilter, onDay, openEvent }: ActivityFeedProps) {
  const inView = day ? events.filter((event) => event.time.startsWith(day)) : events
  const present = (Object.keys(labels) as ActivityKind[]).filter((kind) => inView.some((e) => e.kind === kind))
  const active = filter && present.includes(filter) ? filter : undefined
  const listed = active ? inView.filter((event) => event.kind === active) : inView
  // The closest active day to an empty one the needle was placed on.
  const dayNumber = day ? Number(day.slice(8)) : 0
  const distance = (event: WalletEvent) => Math.abs(Number(event.time.slice(8, 10)) - dayNumber)
  const nearest = day && !inView.length ? [...events].sort((a, b) => distance(a) - distance(b))[0] : undefined

  return (
    <>
      {(present.length > 1 || day) && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          {day && <Chip label={`${dateLabel(day)}  ✕`} selected onPress={() => onDay(undefined)} />}
          {present.length > 1 && (
            <>
              <Chip
                label={`All ${thousands(inView.length)}`}
                selected={!active && !day}
                onPress={() => onFilter(undefined)}
              />
              {present.map((kind) => (
                <Chip
                  key={kind}
                  label={`${labels[kind]} ${thousands(inView.filter((e) => e.kind === kind).length)}`}
                  selected={active === kind}
                  onPress={() => onFilter(active === kind ? undefined : kind)}
                />
              ))}
            </>
          )}
        </ScrollView>
      )}
      <EventList key={`${day}${active}`} events={listed} assets={assets} onOpen={openEvent} />
      {inView.length === 0 && (
        <Text style={[ui.muted, styles.quiet]}>
          {day ? `Nothing recorded on ${dateLabel(day)}.` : 'Nothing happened this month.'}
        </Text>
      )}
      {nearest && (
        <Button
          kind="outline"
          label={`Go to ${dateLabel(nearest.time)}`}
          onPress={() => onDay(Number(nearest.time.slice(8, 10)))}
        />
      )}
      {events.length > 0 && <Credit />}
    </>
  )
}

const styles = StyleSheet.create({
  filters: { gap: 8, paddingTop: 12, paddingBottom: 4 },
  quiet: { paddingVertical: 18 },
})
