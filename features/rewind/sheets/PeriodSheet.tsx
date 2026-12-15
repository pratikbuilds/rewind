import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { dateLabel, plural, type Asset, type WalletEvent } from '@/shared/rewind-model'
import { ActivityChart, type ActivityDay } from '../charts'
import { Credit, EventList, ui } from '../ui'

type Context = {
  assets: Asset[]
  openEvent: (event: WalletEvent) => void
  example: boolean
}

// A week or a month as a bar per day. Tapping a bar narrows the list to that day.
export function PeriodSheet({
  days,
  assets,
  openEvent,
  coverage,
  cut,
  example,
}: Context & { days: ActivityDay[]; coverage?: string; cut?: boolean }) {
  const [selected, setSelected] = useState<string>()
  const events = days
    .slice()
    .reverse()
    .flatMap((d) => d.events)
  const active = days.filter((d) => d.events.length)
  const displayed = selected ? (days.find((d) => d.day === selected)?.events ?? []) : events
  const tokens = new Set(events.flatMap((e) => e.movements.map((m) => m.mint)))
  const swaps = events.filter((e) => e.kind === 'swap')
  const venues = new Map<string, number>()
  for (const { venue } of events) if (venue) venues.set(venue, (venues.get(venue) ?? 0) + 1)
  const [top] = [...venues].sort((a, b) => b[1] - a[1])
  const week = days.length === 7
  return (
    <>
      <Text style={ui.label}>
        {example ? 'SAMPLE  ·  ' : ''}
        {dateLabel(days[0].day)} – {dateLabel(days[days.length - 1].day)} · UTC
      </Text>
      <Text style={ui.heading}>
        {events.length
          ? plural(events.length, 'move') + ' over ' + plural(active.length, 'active day')
          : cut
            ? 'Couldn’t read these days'
            : 'A quiet ' + (week ? 'week' : 'month')}
      </Text>
      {events.length > 0 ? (
        <>
          <Text style={ui.muted}>
            {[
              plural(tokens.size, 'asset'),
              swaps.length ? plural(swaps.length, 'swap') : null,
              top && top[1] > 1 ? `mostly ${top[0]}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <ActivityChart days={days} selected={selected} onSelect={setSelected} />
          <View style={styles.identity}>
            <Text style={[ui.section, { flex: 1 }]}>
              {selected ? dateLabel(selected) + ' · ' + plural(displayed.length, 'move') : 'All activity'}
            </Text>
            {selected && (
              <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setSelected(undefined)}>
                <Text style={ui.label}>Show all</Text>
              </Pressable>
            )}
          </View>
          <View>
            <EventList key={selected} events={displayed} assets={assets} onOpen={openEvent} />
          </View>
        </>
      ) : (
        <Text style={ui.muted}>{cut ? 'This wallet is too busy to read in full.' : 'Nothing happened here.'}</Text>
      )}
      {coverage && <Text style={ui.muted}>{coverage}</Text>}
      <Credit />
    </>
  )
}
const styles = StyleSheet.create({
  identity: { flexDirection: 'row', gap: 12, alignItems: 'center' },
})
