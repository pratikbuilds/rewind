import { useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import {
  dateLabel,
  eventAmount,
  eventHeading,
  eventsWith,
  kinds,
  matchesSearch,
  monthLabel,
  plural,
  thousands,
  utcMonth,
  type ActivityKind,
  type Asset,
  type WalletEvent,
} from '@/shared/rewind-model'
import { AssetRow, Chip, colors, Credit, EventList, Icon, ui } from './ui'

type SearchProps = {
  events: WalletEvent[]
  assets: Asset[]
  months: string[]
  partial: boolean
  openAsset: (asset: Asset) => void
  openEvent: (event: WalletEvent) => void
}

// The Search tab: find a moment by token, app, action, date or signature. Suggestions come
// from what this record actually holds.
export function Search({ events, assets, months, partial, openAsset, openEvent }: SearchProps) {
  const [query, setQuery] = useState('')
  const term = query.trim()
  const foundAssets = term ? assets.filter(({ name, symbol, mint }) => matchesSearch([name, symbol, mint], term)) : []
  const foundEvents = term
    ? events.filter((event) =>
        matchesSearch(
          [
            eventHeading(event, assets),
            eventAmount(event, assets),
            kinds[event.kind],
            event.kind,
            event.venue,
            event.time,
            dateLabel(event.time),
            monthLabel(utcMonth(event.time)),
            event.signature,
            ...event.movements.map((m) => assets.find((a) => a.mint === m.mint)?.name),
          ],
          term,
        ),
      )
    : []
  const suggestions = [
    ...new Set(
      [
        ...events.map((event) => event.venue),
        ...[...assets]
          .sort((a, b) => eventsWith(events, b.mint).length - eventsWith(events, a.mint).length)
          .slice(0, 3)
          .map((asset) => asset.symbol),
        ...(Object.keys(kinds) as ActivityKind[])
          .filter((kind) => events.some((event) => event.kind === kind))
          .map((kind) => kinds[kind]),
      ].filter((item): item is string => !!item),
    ),
  ].slice(0, 8)
  const example = [suggestions[0], months[0] && monthLabel(months[0]).slice(0, 3)].filter(Boolean).join(' ')

  return (
    <>
      <View style={styles.field}>
        <Icon name="search" color={colors.mute} size={20} />
        <TextInput
          accessibilityLabel="Search assets and activity"
          placeholder="Token, app, action or date"
          placeholderTextColor={colors.mute}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          style={styles.input}
        />
        {query.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={12}
            onPress={() => setQuery('')}
          >
            <Icon name="close" color={colors.mute} size={18} />
          </Pressable>
        )}
      </View>
      {!term ? (
        <>
          <Text style={ui.section}>Try</Text>
          <View style={styles.chips}>
            {suggestions.map((item) => (
              <Chip key={item} label={item} onPress={() => setQuery(item)} />
            ))}
          </View>
          <Text style={ui.muted}>Mix words, like “{example.toLowerCase()}”, or paste a signature.</Text>
        </>
      ) : (
        <>
          {foundAssets.length > 0 && <Text style={ui.section}>Assets</Text>}
          {foundAssets.map((asset) => (
            <AssetRow
              key={asset.mint}
              asset={asset}
              caption={plural(eventsWith(events, asset.mint).length, 'move')}
              onPress={() => openAsset(asset)}
            />
          ))}
          {foundEvents.length > 0 && <Text style={ui.section}>Activity · {thousands(foundEvents.length)}</Text>}
          <EventList key={term} events={foundEvents} assets={assets} onOpen={openEvent} />
          {!foundAssets.length && !foundEvents.length && (
            <Text style={ui.muted}>
              Nothing for “{term}”.{partial ? ' Some older moves might be missing.' : ''}
            </Text>
          )}
          {(foundAssets.length > 0 || foundEvents.length > 0) && <Credit />}
        </>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  field: {
    minHeight: 51,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 10,
  },
  input: { flex: 1, color: colors.ink, fontSize: 15, paddingVertical: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
