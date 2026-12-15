import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { BarChart, CandleStickChart, LineChart } from 'react-native-gifted-charts'
import { dateLabel, percentLabel, usd, type AssetDetail, type WalletEvent } from '@/shared/rewind-model'
import { tick } from './haptics'
import { colors, ui } from './ui'

const axes = {
  hideAxesAndRules: true,
  hideYAxisText: true,
  yAxisLabelWidth: 0,
  xAxisLabelsHeight: 0,
  yAxisThickness: 0,
  xAxisThickness: 0,
  disableScroll: true,
  endSpacing: 0,
  noOfSections: 1,
  overflowTop: 0,
  overflowBottom: 0,
}
const candleDate = (seconds: number) => dateLabel(new Date(seconds * 1000).toISOString())
const modes = ['Price', 'Candles', 'Volume'] as const
type Mode = (typeof modes)[number]

export function MarketChart({
  detail,
  events,
  onOpen,
}: {
  detail: AssetDetail
  events: WalletEvent[]
  onOpen: (event: WalletEvent) => void
}) {
  const [mode, setMode] = useState<Mode>('Price')
  const [week, setWeek] = useState(false)
  const [selected, select] = useState<number>()
  const [width, setWidth] = useState(0)
  const history = [...detail.candles].filter((c) => c.slice(0, 5).every(Number.isFinite)).sort((a, b) => a[0] - b[0])
  const withVolume = history.filter((c): c is [number, number, number, number, number, number] => Number.isFinite(c[5]))
  const available = modes.filter(
    (item) => item === 'Price' || (item === 'Candles' ? history.length : withVolume.length),
  )
  const activeMode = available.includes(mode) ? mode : 'Price'
  const volume = activeMode === 'Volume'
  const line = activeMode === 'Price'
  const reference = line && !!detail.prices?.length
  const points: [number, number][] = reference
    ? detail.prices!
    : volume
      ? withVolume.map((c) => [c[0], c[5]])
      : history.map((c) => [c[0], c[4]])
  if (!points.length) return <Text style={ui.muted}>No daily prices for this one.</Text>
  const last = points[points.length - 1]
  const visible = week ? points.filter(([t]) => t > last[0] - 7 * 86400) : points
  const n = visible.length
  const first = visible[0]
  const current = selected === undefined ? undefined : visible[selected]
  const barsInView = reference ? [] : (volume ? withVolume : history).slice(-visible.length)
  const candle = selected === undefined ? undefined : barsInView[selected]
  const values = visible.map((p) => p[1])
  const low = Math.min(...(line || volume ? values : barsInView.map((c) => c[3])))
  const high = Math.max(...(line || volume ? values : barsInView.map((c) => c[2])))
  const min = volume ? 0 : low
  const span = high - min || Math.abs(high) * 0.01 || 1
  const scale = (value: number) => ((value - min) / span) * 88 + (volume ? 0 : 6)
  const initial = reference ? first[1] : barsInView[0]?.[1]
  const change = n > 1 && initial && !volume ? (last[1] / initial - 1) * 100 : undefined
  const step = width / n
  const barWidth = Math.min(28, step * 0.63)
  const common = { ...axes, height: 158, width, maxValue: 100, initialSpacing: step / 2 }
  const bars = { ...common, barWidth, initialSpacing: (step - barWidth) / 2, spacing: step - barWidth }
  const color = volume ? colors.lav : colors.mint
  const xAt = (i: number) => (i + 0.5) * step
  const inspect = (x: number) => {
    const next = Math.max(0, Math.min(n - 1, Math.floor(x / step)))
    // One tick per day crossed, like the record's detents.
    if (next !== selected) tick()
    select(next)
  }
  const dateSpan = [candleDate(first[0]), n > 1 ? candleDate(last[0]) : null].filter(Boolean).join(' – ')
  const label = current ? candleDate(current[0]) : dateSpan
  const value = (current ?? last)[1]
  const activity = visible.map(([time]) =>
    events.find((e) => e.time.startsWith(new Date(time * 1000).toISOString().slice(0, 10))),
  )
  const moment = selected === undefined ? undefined : activity[selected]
  return (
    <View>
      <Text style={styles.price} adjustsFontSizeToFit numberOfLines={1}>
        {usd(value)}
      </Text>
      <View style={styles.legend}>
        {current ? (
          <Text style={styles.change}>
            {volume ? 'Volume' : reference ? 'Price' : 'Daily close'} · {label} UTC
          </Text>
        ) : volume ? (
          <Text style={styles.change}>Daily volume · {candleDate(last[0])} UTC</Text>
        ) : (
          <>
            {change !== undefined && (
              <Text style={[styles.change, { color: change < 0 ? colors.orange : colors.mint }]}>
                {percentLabel(change)}
              </Text>
            )}
            <Text style={ui.muted}>
              {dateSpan} · {detail.candleSource === 'coin' && !reference ? 'UTC close' : 'USD'}
            </Text>
          </>
        )}
      </View>
      <View style={styles.graph} onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))}>
        {width > 0 && (
          <>
            <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
              {line ? (
                <LineChart
                  {...common}
                  data={values.map((v, i) => ({
                    value: scale(v),
                    hideDataPoint: n > 1 && !activity[i],
                    dataPointColor: activity[i] ? colors.lav : color,
                  }))}
                  spacing={step}
                  thickness={2.4}
                  color={color}
                  areaChart
                  dataPointsRadius={4}
                  dataPointsColor={color}
                  startFillColor={color}
                  endFillColor={color}
                  startOpacity={0.26}
                  endOpacity={0.005}
                />
              ) : volume ? (
                <BarChart {...bars} frontColor={color} roundedTop data={values.map((v) => ({ value: scale(v) }))} />
              ) : (
                <CandleStickChart
                  {...bars}
                  data={barsInView.map(([, o, h, l, c]) => {
                    const tint = c >= o ? colors.mint : colors.orange
                    return {
                      open: scale(o),
                      close: scale(c),
                      high: scale(h),
                      low: scale(l),
                      color: tint,
                      verticalLineColor: tint,
                      barBorderColor: tint,
                    }
                  })}
                />
              )}
            </View>
            {current && selected !== undefined && (
              <View pointerEvents="none" style={[styles.cursor, { left: xAt(selected) }]} />
            )}
            <View
              style={StyleSheet.absoluteFill}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={activeMode + ' chart'}
              accessibilityValue={{ text: label + ', ' + usd(value) }}
              accessibilityActions={[
                { name: 'increment' },
                { name: 'decrement' },
                { name: 'activate', label: 'Reset chart' },
              ]}
              onAccessibilityAction={({ nativeEvent: { actionName } }) =>
                select(
                  actionName === 'activate'
                    ? undefined
                    : Math.max(0, Math.min(n - 1, (selected ?? n - 1) + (actionName === 'increment' ? 1 : -1))),
                )
              }
              onStartShouldSetResponder={() => true}
              onResponderGrant={(e) => inspect(e.nativeEvent.locationX)}
              onResponderMove={(e) => inspect(e.nativeEvent.locationX)}
              onResponderTerminationRequest={() => true}
            />
          </>
        )}
      </View>
      <View style={styles.between}>
        {visible.map(([t], i) =>
          i === 0 || i === n - 1 || (n > 4 && i === Math.floor(n / 2)) ? (
            <Text style={styles.date} key={t}>
              {candleDate(t)}
            </Text>
          ) : null,
        )}
      </View>
      <View style={styles.controls}>
        {available.map((item) => (
          <Pressable
            key={item}
            accessibilityRole="tab"
            accessibilityState={{ selected: item === activeMode }}
            style={[styles.tab, item === activeMode && styles.chosen]}
            onPress={() => {
              setMode(item)

              select(undefined)
            }}
          >
            <Text style={[styles.option, item === activeMode && styles.active]}>{item}</Text>
          </Pressable>
        ))}
        {points.length > 7 && (
          <Pressable
            style={styles.trailing}
            accessibilityRole="button"
            accessibilityLabel={week ? 'Show full history' : 'Show last 7 days'}
            onPress={() => {
              setWeek(!week)
              select(undefined)
            }}
          >
            <Text style={styles.range}>
              {week ? '7D' : points.length === 30 && last[0] - points[0][0] === 29 * 86400 ? '30D' : 'All'} ⇄
            </Text>
          </Pressable>
        )}
      </View>
      {current ? (
        <Pressable accessibilityRole="button" onPress={() => select(undefined)} style={styles.readout}>
          {candle && (
            <>
              <Text style={ui.muted}>
                Open {usd(candle[1])} · Close {usd(candle[4])}
              </Text>
              <Text style={ui.muted}>
                Low {usd(candle[3])} · High {usd(candle[2])}
              </Text>
            </>
          )}
          <Text style={styles.range}>{candle?.[5] != null ? 'Volume ' + usd(candle[5]) + ' · ' : ''}Reset chart</Text>
        </Pressable>
      ) : (
        <View style={[styles.between, styles.readout]}>
          <Text style={ui.muted}>
            Low <Text style={ui.text}>{usd(low)}</Text>
          </Text>
          <Text style={ui.muted}>
            High <Text style={ui.text}>{usd(high)}</Text>
          </Text>
        </View>
      )}
      {mode === 'Candles' && !current && (
        <Text style={styles.hint}>
          {n} daily {n === 1 ? 'candle' : 'candles'} ·{' '}
          {detail.candleSource === 'coin' ? 'CoinGecko USD' : 'Solana pool'} · Tap one for details
        </Text>
      )}
      {moment ? (
        <Pressable accessibilityRole="button" style={styles.eventLink} onPress={() => onOpen(moment)}>
          <Text style={styles.range}>See the move on {dateLabel(moment.time)} →</Text>
        </Pressable>
      ) : line && activity.some(Boolean) && !current ? (
        <Text style={styles.hint}>● Days with a move · Drag to see any day</Text>
      ) : null}
    </View>
  )
}

export type ActivityDay = { day: string; events: WalletEvent[] }
export function ActivityChart({
  days,
  selected,
  onSelect,
}: {
  days: ActivityDay[]
  selected?: string
  onSelect: (day?: string) => void
}) {
  const [width, setWidth] = useState(0)
  const peak = Math.max(1, ...days.map((d) => d.events.length))
  const weekly = days.length === 7
  const step = width / days.length
  const barWidth = step * (weekly ? 0.43 : 0.62)
  return (
    <View style={styles.activity} onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))}>
      {width > 0 && (
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={styles.plot}>
          <BarChart
            {...axes}
            width={width}
            height={82}
            maxValue={peak}
            barWidth={barWidth}
            spacing={step - barWidth}
            initialSpacing={(step - barWidth) / 2}
            barBorderTopLeftRadius={3}
            barBorderTopRightRadius={3}
            data={days.map(({ day, events }) => ({
              value: events.length,
              frontColor: selected
                ? day === selected
                  ? colors.mint
                  : '#605476'
                : events.length === peak
                  ? colors.mint
                  : colors.lav,
            }))}
          />
        </View>
      )}
      <View style={styles.dayRow}>
        {days.map(({ day, events }, i) => (
          <Pressable
            key={day}
            accessibilityRole="button"
            accessibilityState={{ selected: selected === day }}
            accessibilityLabel={dateLabel(day) + ', ' + events.length + (events.length === 1 ? ' move' : ' moves')}
            disabled={!events.length}
            onPress={() => onSelect(day === selected ? undefined : day)}
            style={styles.day}
          >
            {!weekly && <View />}
            {weekly && <Text style={[styles.date, events.length > 0 && styles.active]}>{events.length || '–'}</Text>}
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.date, styles.dayLabel, selected === day && { color: colors.mint }]}
            >
              {weekly
                ? new Date(day).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
                : i % (days.length <= 14 ? 3 : 7) === 0
                  ? String(i + 1)
                  : ''}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  hint: { fontSize: 12, color: colors.lav, marginTop: 12 },
  eventLink: { minHeight: 44, justifyContent: 'center' },
  price: { fontSize: 43, letterSpacing: -1.9, color: colors.ink, fontWeight: '500', fontVariant: ['tabular-nums'] },
  change: { color: colors.ink, fontSize: 15, fontWeight: '500' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  graph: { height: 166, marginTop: 20, overflow: 'hidden' },
  cursor: { position: 'absolute', height: 160, borderLeftWidth: 1, borderColor: colors.ink, opacity: 0.72 },
  date: { fontSize: 12, color: colors.mute, textAlign: 'center', minWidth: 17 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    marginTop: 9,
    flexWrap: 'wrap',
  },
  tab: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 2, borderColor: 'transparent' },
  chosen: { borderColor: colors.lav },
  option: { fontSize: 15, color: colors.mute, fontWeight: '500' },
  active: { color: colors.ink },
  trailing: { marginLeft: 'auto', minHeight: 44, justifyContent: 'center' },
  range: { fontSize: 14, color: colors.lav, fontWeight: '500' },
  readout: { gap: 5, paddingTop: 13 },
  activity: { height: 140, marginTop: 8 },
  plot: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 26,
    height: 87,
    overflow: 'hidden',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  dayRow: { flex: 1, flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 },
  // Wider than one day of a month, so a two-digit date stays on one line.
  dayLabel: { width: 32 },
})
