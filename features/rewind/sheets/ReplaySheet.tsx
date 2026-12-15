import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import {
  bestAndWorstCalls,
  compactNumber,
  dateLabel,
  eventAmount,
  kinds,
  monthLabel,
  type Asset,
  type WalletEvent,
} from '@/shared/rewind-model'
import { contextLine, contextMints, marketContext } from '../data/market-context'
import { useMarketHistory } from '../data/queries'
import { crackle, sound, voiceOf } from '../sound'
import { Vinyl } from '../record/Vinyl'
import { Button, colors, Credit, EventGlyph, Icon, ui } from '../ui'

const dwell = 3400

type ReplayProps = {
  // Oldest first: a replay runs forward through the month.
  events: WalletEvent[]
  assets: Asset[]
  index: number
  onIndex: (index: number) => void
  month: string
  seed: string
  size: number
  example: boolean
  // Events in the month, when the replay shows only its highlights.
  total: number
  openEvent: (event: WalletEvent) => void
  done: () => void
}

export function ReplaySheet({
  events,
  assets,
  index,
  onIndex,
  month,
  seed,
  size,
  example,
  total,
  openEvent,
  done,
}: ReplayProps) {
  const event = events[index]
  const last = index === events.length - 1
  const [paused, setPaused] = useState(false)
  // Finishing belongs to one moment, so stepping anywhere resumes playback.
  const [finishedAt, setFinishedAt] = useState<number>()
  const finished = finishedAt === index
  const [run, setRun] = useState(0)
  const progress = useSharedValue(0)
  const fill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }))
  const history = useMarketHistory(contextMints(event), example)
  const line = contextLine(event, marketContext(event, assets, history))
  const [audible, setAudible] = useState(true)
  const calls = bestAndWorstCalls(events, assets)
  const voice = voiceOf(event, assets, calls.best?.event.id, calls.worst?.event.id)

  // Each moment is heard and felt as it arrives.
  useEffect(() => {
    sound(voice, audible)
    // Toggling sound should not replay the moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id, run])

  // Surface noise runs while the record is turning.
  const turning = audible && !paused && finishedAt !== index
  useEffect(() => {
    crackle(turning)
    return () => crackle(false)
  }, [turning])

  // A screen reader needs longer than the dwell, so it starts paused.
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => on && setPaused(true))
  }, [])

  function advance() {
    if (last) setFinishedAt(index)
    else onIndex(index + 1)
  }

  // Where the bar resumes from. Tracked here because a shared value written
  // on this thread cannot be read back until the UI thread has applied it.
  const resume = useRef(0)
  useEffect(() => {
    resume.current = 0
  }, [index, run])

  useEffect(() => {
    const from = resume.current
    progress.set(from)
    if (paused || finished) return
    progress.set(
      withTiming(1, { duration: dwell * (1 - from), easing: Easing.linear }, (complete) => {
        'worklet'
        if (complete) scheduleOnRN(advance)
      }),
    )
    return () => {
      resume.current = progress.get()
      cancelAnimation(progress)
    }
    // `advance` closes over the current index, which is already a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, run, paused, finished, progress])

  const step = (to: number) => {
    setFinishedAt(undefined)
    setRun((count) => count + 1)
    onIndex(Math.max(0, Math.min(events.length - 1, to)))
  }
  const segmented = events.length <= 16

  return (
    <View style={styles.fill}>
      <View
        style={styles.progress}
        accessibilityRole="progressbar"
        accessibilityLabel={`${index + 1} of ${events.length}`}
      >
        {(segmented ? events : [event]).map((item, i) => (
          <View key={item.id} style={styles.segment}>
            {segmented ? (
              i < index ? (
                <View style={[styles.bar, { width: '100%' }]} />
              ) : i === index ? (
                <Animated.View style={[styles.bar, fill]} />
              ) : null
            ) : (
              <View style={[styles.bar, { width: `${((index + 1) / events.length) * 100}%` }]} />
            )}
          </View>
        ))}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={paused ? 'Resume replay' : 'Pause replay'}
        onPress={() => setPaused(!paused)}
        style={styles.story}
      >
        {/* The record turns each moment to the top. Tapping its sticker opens the transaction. */}
        <Vinyl
          size={size}
          seed={seed}
          month={month}
          events={events}
          day={Number(event.time.slice(8, 10))}
          dim
          onTapCenter={() => openEvent(event)}
        />
        {/* Each moment's words fade in while the record glides to its day. */}
        <Animated.View key={event.id} entering={FadeIn.duration(450)} style={styles.words}>
          <Text style={ui.label}>
            {dateLabel(event.time).toUpperCase()} · {index + 1} OF {events.length}
            {paused ? ' · PAUSED' : ''}
          </Text>
          <View style={styles.headline}>
            <EventGlyph event={event} assets={assets} size={38} />
            <Text style={styles.title} adjustsFontSizeToFit numberOfLines={2}>
              {eventAmount(event, assets)}
            </Text>
          </View>
          <Text style={styles.copy}>
            {[kinds[event.kind], event.venue, example ? 'Sample event' : null].filter(Boolean).join(' · ')}
          </Text>
          {line && <Text style={styles.context}>{line}</Text>}
          {total > events.length && index === 0 && (
            <Text style={ui.muted}>
              {events.length} highlights from {compactNumber(total)} events
            </Text>
          )}
        </Animated.View>
      </Pressable>

      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: audible }}
        accessibilityLabel="Sound"
        hitSlop={12}
        onPress={() => setAudible(!audible)}
        style={styles.sound}
      >
        <Icon name={audible ? 'sound' : 'mute'} size={22} color={audible ? colors.ink : colors.mute} />
      </Pressable>
      <View style={{ alignItems: 'center' }}>
        <Credit />
      </View>
      <Button label="View transaction" kind="quiet" onPress={() => openEvent(event)} />
      <View style={styles.transport}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous moment"
          disabled={!index}
          onPress={() => step(index - 1)}
          style={[styles.round, !index && styles.off]}
        >
          <Icon name="previous" size={24} />
        </Pressable>
        {finished ? (
          <Button label={`Finish ${monthLabel(month).split(' ')[0]}`} icon="check" style={styles.fill} onPress={done} />
        ) : (
          <Button
            label={paused ? 'Play' : 'Pause'}
            icon={paused ? 'play' : 'pause'}
            style={styles.fill}
            onPress={() => setPaused(!paused)}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={last ? 'Replay from the start' : 'Next moment'}
          onPress={() => step(last ? 0 : index + 1)}
          style={styles.round}
        >
          <Icon name={last ? 'refresh' : 'forward'} size={24} />
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  sound: { position: 'absolute', top: 26, right: 2, zIndex: 2, padding: 6 },
  fill: { flex: 1 },
  progress: { flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.line, overflow: 'hidden' },
  bar: { height: 3, backgroundColor: colors.lav },
  story: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: 13, paddingVertical: 18 },
  words: { alignItems: 'center', gap: 13 },
  headline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 6 },
  title: { flexShrink: 1, color: colors.ink, fontSize: 30, letterSpacing: -1.2, fontWeight: '500' },
  copy: { color: colors.mute, fontSize: 16, textAlign: 'center' },
  context: { color: colors.ink, fontSize: 15, textAlign: 'center', opacity: 0.86 },
  transport: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 4 },
  round: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.line,
  },
  off: { opacity: 0.35 },
})
