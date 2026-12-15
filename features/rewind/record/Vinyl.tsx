import { useEffect, useMemo, useState } from 'react'
import { View } from 'react-native'
import {
  GestureDetector,
  GestureHandlerRootView,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler'
import { cancelAnimation, Easing, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { dateLabel, monthLabel, type WalletEvent } from '@/shared/rewind-model'
import { RecordFace } from './RecordFace'
import { tick } from '../haptics'
import { dayAtPoint, dayUnderNeedle, nearestActiveDay, restAngle, turnDelta } from './record-motion'

type VinylProps = {
  size: number
  seed: string
  month: string
  events: WalletEvent[]
  // The day resting under the needle. Without one the record sits at the start of the month.
  day?: number
  // Turning the record or tapping a groove reads a day. It never leaves the month.
  onDay?: (day: number) => void
  onTapCenter?: () => void
  // Quietens the other days while one moment is being told.
  dim?: boolean
}

const settle = { duration: 420, dampingRatio: 0.9 }
// Replay glides from one moment to the next instead of snapping to it.
const glide = { duration: 900, easing: Easing.inOut(Easing.cubic) }

export function Vinyl({ size, seed, month, events, day, onDay, onTapCenter, dim }: VinylProps) {
  const radius = size / 2
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
  const active = useMemo(() => [...new Set(events.map(({ time }) => Number(time.slice(8, 10))))], [events])
  const rotation = useSharedValue(day ? restAngle(day, days) : 0)
  const previous = useSharedValue({ x: 0, y: 0 })
  const reading = useSharedValue(day ?? 0)
  const turning = useSharedValue(false)
  // The day lit while a turn is in progress, ahead of the screen catching up.
  const [live, setLive] = useState(0)

  // Arrows, search, replay and accessibility can pick a day from outside.
  // A day read by the gesture itself is already where the record is heading.
  useEffect(() => {
    if (turning.get()) return
    reading.set(day ?? 0)
    const from = rotation.get()
    const to = day ? restAngle(day, days, from) : Math.round(from / (2 * Math.PI)) * 2 * Math.PI
    rotation.set(dim ? withTiming(to, glide) : withSpring(to, settle))
  }, [day, days, month, seed, dim, rotation, reading, turning])

  function read(next: number) {
    'worklet'
    if (next === reading.get()) return
    reading.set(next)
    scheduleOnRN(tick)
    scheduleOnRN(setLive, next)
    if (onDay) scheduleOnRN(onDay, next)
  }

  const pan = usePanGesture({
    enabled: !!onDay,
    minDistance: 5,
    maxPointers: 1,
    onBegin: ({ x, y }) => {
      'worklet'
      previous.set({ x: x - radius, y: y - radius })
    },
    onActivate: () => {
      'worklet'
      cancelAnimation(rotation)
      turning.set(true)
    },
    onUpdate: (event) => {
      'worklet'
      const x = event.x - radius
      const y = event.y - radius
      rotation.set(rotation.get() + turnDelta(previous.get().x, previous.get().y, x, y, radius))
      previous.set({ x, y })
      read(dayUnderNeedle(rotation.get(), days))
    },
    onDeactivate: (event) => {
      'worklet'
      // Carry a flick a little further, then settle on the nearest day with activity.
      const x = event.x - radius
      const y = event.y - radius
      const speed = (x * event.velocityY - y * event.velocityX) / Math.max(x * x + y * y, radius * radius * 0.1)
      const carried = rotation.get() + (event.canceled ? 0 : Math.min(1.1, Math.max(-1.1, speed * 0.14)))
      const next = nearestActiveDay(dayUnderNeedle(carried, days), active, days)
      read(next)
      turning.set(false)
      rotation.set(withSpring(restAngle(next, days, carried), settle))
      scheduleOnRN(setLive, 0)
    },
  })

  const tap = useTapGesture({
    maxDistance: 5,
    onActivate: ({ x, y }) => {
      'worklet'
      const distance = Math.hypot(x - radius, y - radius)
      if (distance < radius * 0.435) {
        if (onTapCenter) {
          scheduleOnRN(tick)
          scheduleOnRN(onTapCenter)
        }
        return
      }
      const picked = dayAtPoint(x - radius, y - radius, radius, rotation.get(), days)
      if (!picked || !onDay) return
      scheduleOnRN(tick)
      scheduleOnRN(onDay, picked)
    },
  })

  const gesture = useCompetingGestures(pan, tap)
  const shown = live || day || 0
  const actions = [
    ...(onDay && (day ?? 0) < days ? [{ name: 'increment', label: 'Next day' }] : []),
    ...(onDay && (day ?? 0) > 1 ? [{ name: 'decrement', label: 'Previous day' }] : []),
    ...(onTapCenter ? [{ name: 'activate', label: 'Replay month' }] : []),
  ]
  return (
    // Android Modals have their own native root. The fixed bounds also keep
    // gesture coordinates stable while only the grooves rotate underneath.
    <GestureHandlerRootView style={{ width: size, height: size, alignSelf: 'center' }}>
      <GestureDetector gesture={gesture} touchAction="none">
        <View
          accessible
          accessibilityRole={onDay ? 'adjustable' : onTapCenter ? 'button' : 'image'}
          accessibilityLabel={onDay ? 'Record, turn to move through the days' : 'Wallet record'}
          accessibilityValue={{
            text: shown ? dateLabel(`${month}-${String(shown).padStart(2, '0')}`) : monthLabel(month),
          }}
          accessibilityHint={onDay ? 'Tap a groove to read that day' : undefined}
          accessibilityActions={actions}
          onAccessibilityAction={({ nativeEvent }) => {
            const action = nativeEvent.actionName
            if (!actions.some(({ name }) => name === action)) return
            tick()
            if (action === 'activate') onTapCenter?.()
            else onDay?.(Math.max(1, Math.min(days, (day ?? 0) + (action === 'increment' ? 1 : -1))))
          }}
          style={{ width: size, height: size, borderRadius: radius }}
        >
          <RecordFace
            size={size}
            seed={seed}
            month={month}
            events={events}
            rotation={rotation}
            highlightedDay={shown}
            focusDay={dim ? shown : undefined}
          />
          {/* The needle. Whatever rests beneath it is the day being read. */}
          {shown > 0 && (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: -5,
                left: radius - 5,
                borderLeftWidth: 5,
                borderRightWidth: 5,
                borderTopWidth: 8,
                borderLeftColor: 'transparent',
                borderRightColor: 'transparent',
                borderTopColor: '#74ECC7',
              }}
            />
          )}
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  )
}
