'use no memo'
import { FlexWidget, TextWidget } from 'react-native-android-widget'
import type { DayResult } from '@/shared/rewind-model'
import { Card, Empty, Footer, ink, line, mint, mute, orange, type WidgetProps } from './parts'

const looks: Record<DayResult, { fill: `#${string}`; text: `#${string}` }> = {
  profit: { fill: mint, text: '#101012' },
  loss: { fill: orange, text: '#101012' },
  even: { fill: '#4A4A52', text: ink },
  quiet: { fill: line, text: mute },
  later: { fill: '#101012', text: '#55555E' },
}

const gap = 4
const weekdays = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

// The month as a calendar. Each day is coloured by whether what was sold
// that day made a profit or a loss. Squares are sized from the widget: the
// library would otherwise give each one the width of its own number.
export function MonthWidget({ snapshot, width, height }: WidgetProps) {
  if (!snapshot) return <Empty text="Open Rewind to choose a wallet." />
  const { month, name, offset, days } = snapshot.month
  const count = (result: DayResult) => days.filter((day) => day === result).length
  const weeks = Math.ceil((offset + days.length) / 7)
  // A short widget gives its room to the days.
  const roomy = height >= 220
  const wide = Math.floor((width - 32 - gap * 6) / 7)
  const tall = Math.max(12, Math.floor((height - (roomy ? 104 : 74)) / weeks) - gap)
  const square = (
    key: number,
    text: string,
    look: { fill: `#${string}`; text: `#${string}` },
    squareHeight: number,
  ) => (
    <FlexWidget
      key={key}
      style={{
        width: wide,
        height: squareHeight,
        borderRadius: 8,
        backgroundColor: look.fill,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <TextWidget text={text} style={{ fontSize: 11, fontWeight: '600', color: look.text }} />
    </FlexWidget>
  )
  const row = { flexDirection: 'row', flexGap: gap } as const
  return (
    <Card link={`month=${month}`}>
      <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', width: 'match_parent' }}>
        <FlexWidget style={{ flex: 1 }}>
          <TextWidget text={name} maxLines={1} style={{ fontSize: 16, fontWeight: '700', color: ink }} />
        </FlexWidget>
        <TextWidget text={`${count('profit')} up`} style={{ fontSize: 12, fontWeight: '600', color: mint }} />
        <TextWidget text={`   ${count('loss')} down`} style={{ fontSize: 12, fontWeight: '600', color: orange }} />
      </FlexWidget>
      <FlexWidget style={{ flexDirection: 'column', flexGap: gap }}>
        {roomy && (
          <FlexWidget style={row}>
            {weekdays.map((letter, i) => square(i, letter, { fill: '#101012', text: mute }, 14))}
          </FlexWidget>
        )}
        {Array.from({ length: weeks }, (_, week) => (
          <FlexWidget key={week} style={row}>
            {weekdays.map((_, weekday) => {
              const index = week * 7 + weekday - offset
              const result = days[index]
              return square(weekday, result ? String(index + 1) : ' ', looks[result ?? 'later'], tall)
            })}
          </FlexWidget>
        ))}
      </FlexWidget>
      <Footer note={`Sales · ${snapshot.sample ? 'Sample' : snapshot.wallet}`} time={snapshot.updatedAt} />
    </Card>
  )
}
