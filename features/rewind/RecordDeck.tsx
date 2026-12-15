import { Pressable, StyleSheet, Text, View } from 'react-native'
import { monthLabel, type WalletEvent } from '@/shared/rewind-model'
import { Vinyl } from './record/Vinyl'
import { colors, Icon } from './ui'

export type Tab = 'Moments' | 'Activity'
const tabs: Tab[] = ['Moments', 'Activity']

type RecordDeckProps = {
  size: number
  seed: string
  // Loaded months, newest first.
  months: string[]
  month: string
  events: WalletEvent[]
  day?: number
  tab: Tab
  onDay: (day: number) => void
  onMonth: (month: string) => void
  onPickMonth: () => void
  onTab: (tab: Tab) => void
  onReplay: () => void
  onSummary: () => void
}

// The player: the record reads days, the arrows beside the title change
// month, and the tabs choose what the feed below shows.
export function RecordDeck(props: RecordDeckProps) {
  const { months, month, events, day, tab } = props
  const index = months.indexOf(month)
  const oldest = index >= months.length - 1
  const newest = index <= 0
  return (
    <>
      <View style={styles.player}>
        <Vinyl
          size={props.size}
          seed={props.seed}
          month={month}
          events={events}
          day={day}
          onDay={props.onDay}
          onTapCenter={events.length ? props.onReplay : undefined}
        />
        <View style={styles.monthRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Older month"
            disabled={oldest}
            onPress={() => props.onMonth(months[index + 1])}
            style={[styles.step, oldest && styles.hidden]}
          >
            <Icon name="prev" color={colors.mute} size={22} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Choose month, ${monthLabel(month)}`}
            disabled={months.length < 2}
            onPress={props.onPickMonth}
            style={styles.month}
          >
            <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>
              {day ? `${day} ` : ''}
              {monthLabel(month).slice(0, -5)} <Text style={styles.year}>{month.slice(0, 4)}</Text>
            </Text>
            {months.length > 1 && <Icon name="down" color={colors.mute} size={18} />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Newer month"
            disabled={newest}
            onPress={() => props.onMonth(months[index - 1])}
            style={[styles.step, newest && styles.hidden]}
          >
            <Icon name="next" color={colors.mute} size={22} />
          </Pressable>
        </View>
      </View>
      <View style={styles.tabs}>
        {tabs.map((name) => (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === name }}
            onPress={() => props.onTab(name)}
            style={[styles.tab, tab === name && styles.selectedTab]}
          >
            <Text style={[styles.tabLabel, tab === name && styles.selectedLabel]}>{name}</Text>
          </Pressable>
        ))}
        {events.length > 0 && (
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Replay month"
              style={styles.replay}
              onPress={props.onReplay}
            >
              <Icon name="play" color={colors.mute} size={18} />
              <Text style={styles.tabLabel}>Replay</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open month summary"
              style={styles.summary}
              onPress={props.onSummary}
            >
              <Icon name="calendar" size={21} />
            </Pressable>
          </View>
        )}
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  player: { paddingTop: 5, paddingBottom: 9 },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 5,
    paddingHorizontal: 12,
  },
  step: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
  month: { flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  title: { color: colors.ink, fontSize: 27, fontWeight: '500', letterSpacing: -1.05, textAlign: 'center' },
  year: { color: '#B3B2BA', fontWeight: '400' },
  tabs: {
    marginHorizontal: 22,
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 25,
  },
  tab: { minHeight: 46, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  selectedTab: { borderBottomColor: colors.lav },
  tabLabel: { color: colors.mute, fontSize: 16, fontWeight: '500' },
  selectedLabel: { color: colors.ink },
  actions: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 6 },
  replay: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6 },
  summary: { width: 44, height: 46, alignItems: 'center', justifyContent: 'center' },
})
