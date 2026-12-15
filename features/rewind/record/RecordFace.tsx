import { memo, useContext } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated'
import type { ActivityKind, WalletEvent } from '@/shared/rewind-model'
import { Pressing } from './pressing'

const waveColors: Record<ActivityKind, string> = {
  swap: '#e6e1f7',
  receive: '#77ffd4',
  send: '#a49bf8',
  stake: '#c9b2ff',
}

// Keep the print and the waveform identical on every visit to a record.
function randomSequence(seed: string) {
  let n = 331
  for (const ch of seed) n = (Math.imul(31, n) + ch.charCodeAt(0)) | 0
  return () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296
}

export function RecordMark({ seed, size }: { seed: string; size: number }) {
  const random = randomSequence(seed)
  const cell = size / 7
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      {Array.from({ length: 28 }, (_, index) => {
        const col = index % 4
        const row = Math.floor(index / 4)
        if (random() <= 0.49 && !(col === 2 && row === 3)) return null
        return (col === 3 ? [col] : [col, 6 - col]).map((x) => (
          <View
            key={x}
            style={{
              position: 'absolute',
              top: row * cell,
              left: x * cell,
              width: cell + 0.23,
              height: cell + 0.23,
              backgroundColor: '#19161d',
            }}
          />
        ))
      })}
    </View>
  )
}

const rimGuides = new Set([1, 7, 14, 21, 28])

type FaceProps = {
  size: number
  seed: string
  month: string
  events: WalletEvent[]
  rotation?: SharedValue<number>
  highlightedDay?: number
  // Quietens every other day's waveform while one moment is being told.
  focusDay?: number
}

export const RecordFace = memo(function RecordFace({
  size,
  seed,
  month,
  events,
  rotation,
  highlightedDay,
  focusDay,
}: FaceProps) {
  // The printed label stays stationary while the dates travel upright with their grooves.
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation?.value ?? 0}rad` }] }))
  const upright = useAnimatedStyle(() => ({ transform: [{ rotate: `${-(rotation?.value ?? 0)}rad` }] }))
  // Weekly artwork is drawn in a 1000-unit square. Only the grooves are pre-rendered.
  const unit = size / 1000
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
  const byDay = Array.from({ length: days }, (): WalletEvent[] => [])
  for (const event of events) byDay[Number(event.time.slice(8, 10)) - 1]?.push(event)
  const random = randomSequence(seed + month)
  function polar(angle: number, distance: number, width: number, height: number) {
    return {
      width: width * unit,
      height: height * unit,
      left: (500 + Math.sin(angle) * distance - width / 2) * unit,
      top: (500 - Math.cos(angle) * distance - height / 2) * unit,
      transform: [{ rotate: `${angle}rad` }],
    }
  }
  const sector = (2 * Math.PI) / days
  const ink = '#19161d'
  const pressing = useContext(Pressing)
  // A Genesis pressing is printed on mint paper.
  const paper = pressing.genesis ? '#74ECC7' : '#c6b2ff'
  const name =
    seed === 'rewind-example'
      ? 'EXAMPLE'
      : pressing.name && pressing.name.length <= 16
        ? pressing.name
        : seed.length > 10
          ? seed.slice(0, 4) + '…' + seed.slice(-4)
          : seed
  function lettering(text: string, bottom = false) {
    return Array.from(text, (char, index) => {
      const tilt = ((index - (text.length - 1) / 2) * 1.92 * (bottom ? -1 : 1)) / text.length
      return (
        <Text
          allowFontScaling={false}
          key={index}
          style={{
            position: 'absolute',
            ...polar(tilt + (bottom ? Math.PI : 0), 135, 28, 30),
            transform: [{ rotate: `${tilt}rad` }],
            color: ink,
            fontFamily: 'monospace',
            fontWeight: 'bold',
            textAlign: 'center',
            includeFontPadding: false,
            fontSize: 19 * unit,
            lineHeight: 30 * unit,
          }}
        >
          {char}
        </Text>
      )
    })
  }
  function circle(radius: number, backgroundColor: string) {
    return (
      <View
        style={{
          position: 'absolute',
          ...polar(0, 0, radius * 2, radius * 2),
          borderRadius: radius * unit,
          backgroundColor,
        }}
      />
    )
  }
  return (
    <View style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Animated.View style={[StyleSheet.absoluteFill, turn]} renderToHardwareTextureAndroid>
        <Image
          source={require('../../../assets/images/rewind-vinyl.png')}
          fadeDuration={0}
          style={{ width: size, height: size }}
        />
        {byDay.map((list, day) => {
          const start = sector * day
          const highlighted = highlightedDay === day + 1
          const peak = Math.min(184, 55 + list.length * 34)
          return (
            <Animated.View
              key={day}
              style={[
                StyleSheet.absoluteFill,
                // The light moves between days with the turn rather than jumping.
                !!focusDay && {
                  opacity: focusDay === day + 1 ? 1 : 0.3,
                  transitionProperty: 'opacity',
                  transitionDuration: 600,
                },
              ]}
            >
              {highlighted || rimGuides.has(day + 1) ? (
                <Animated.Text
                  allowFontScaling={false}
                  style={[
                    {
                      position: 'absolute',
                      ...polar(start + sector / 2, 438, 70, 40),
                      textAlign: 'center',
                      includeFontPadding: false,
                      fontSize: (highlighted ? 34 : 29) * unit,
                      lineHeight: 40 * unit,
                      fontWeight: highlighted ? '700' : '500',
                      color: highlighted ? '#BAF2DD' : '#E9E7EF94',
                      fontVariant: ['tabular-nums'],
                    },
                    upright,
                  ]}
                >
                  {String(day + 1).padStart(2, '0')}
                </Animated.Text>
              ) : (
                <View
                  style={{
                    position: 'absolute',
                    ...polar(start + sector / 2, 439, 2, 12),
                    backgroundColor: '#ffffff70',
                  }}
                />
              )}
              {list.length ? (
                Array.from({ length: 16 }, (_, bar) => {
                  const angle = start + (sector * (bar + 1)) / 17
                  const height = peak * (0.42 + 0.55 * Math.sin((bar * Math.PI) / 16)) * (0.65 + random() * 0.43)
                  const { kind } = list[Math.floor((bar * list.length) / 16)]
                  return (
                    <View
                      key={bar}
                      style={{
                        position: 'absolute',
                        ...polar(angle, 234 + height / 2, 2.68, height),
                        backgroundColor: waveColors[kind],
                        opacity: 0.76 + random() * 0.24,
                      }}
                    />
                  )
                })
              ) : (
                <View
                  style={{
                    position: 'absolute',
                    ...polar(start + sector / 2, 234, sector * 213, 2),
                    backgroundColor: '#ffffff44',
                  }}
                />
              )}
            </Animated.View>
          )
        })}
      </Animated.View>
      {circle(164, paper)}
      {circle(158, '#0b0b1040')}
      {circle(157, paper)}
      {lettering(name.toUpperCase())}
      {lettering(pressing.genesis ? 'GENESIS' : 'REWIND', true)}
      <View style={{ position: 'absolute', ...polar(0, 0, 146, 146) }}>
        <RecordMark seed={seed} size={146 * unit} />
      </View>
      {circle(15, paper)}
      {circle(10, '#0a0a0a')}
    </View>
  )
})
