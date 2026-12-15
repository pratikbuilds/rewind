import { useCallback, useEffect, useState } from 'react'
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { dateLabel, kinds, monthLabel, utcMonth, type WalletEvent } from '@/shared/rewind-model'
import { exampleRecord } from './data/example'
import { Vinyl } from './record/Vinyl'
import { Button, colors, Icon, Chip } from './ui'

type OnboardingProps = {
  onConnect: () => void
  onPaste: () => void
  onSkip: () => void
  onDismiss?: () => void
  connecting: boolean
  error?: string
}

const steps = ['Welcome', 'Try the record', 'Alerts', 'Choose a wallet'] as const
type Step = (typeof steps)[number]
const months = [...new Set(exampleRecord.events.map(({ time }) => utcMonth(time)))]
const tracks = months.map((month) => exampleRecord.events.filter(({ time }) => utcMonth(time) === month))
const alertExamples = [
  { metric: 'Price', title: 'SOL is back at $60', detail: 'Your swap price on Jupiter' },
  { metric: 'Liquidity', title: 'JUP liquidity fell below $2M', detail: 'Across tracked pools on Solana' },
  { metric: 'Holders', title: 'Top 10 holders crossed 40%', detail: 'Concentration alert for JUP' },
]
const entrance = FadeInDown.duration(230)

function sampleTitle(event: WalletEvent) {
  const values = event.movements.map(({ amount, mint }) => {
    const token = exampleRecord.assets.find((asset) => asset.mint === mint)
    return `${amount} ${token?.symbol ?? ''}`
  })
  return event.kind === 'swap' ? values.join(' → ') : `${kinds[event.kind]} ${values[0]}`
}

export function Onboarding({ onConnect, onPaste, onSkip, connecting, error, onDismiss }: OnboardingProps) {
  const [step, setStep] = useState<Step>('Welcome')
  const [alert, setAlert] = useState(alertExamples[0])
  const alerts = step === 'Alerts'
  const [track, setTrack] = useState(0)
  const [selected, setSelected] = useState<WalletEvent>()
  const { width, height, fontScale } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const available = height - insets.top - insets.bottom
  const compact = available < 740 || fontScale > 1.2
  const welcome = step === 'Welcome'
  const preview = step === 'Try the record'
  const access = step === 'Choose a wallet'
  // Keep the skip action in view at ordinary text sizes. Larger text can scroll.
  const spaceForRecord = available - (compact ? 495 : 520)
  const size = Math.min(340, width - 44, Math.max(154, Math.min(spaceForRecord, height * (access ? 0.255 : 0.37))))
  const titleSize = Math.min(52, (width - 44) / 6.1, Math.max(36, height * 0.06))
  const events = tracks[track]
  const event = selected && events.includes(selected) ? selected : events[0]
  const month = months[track]

  const back = useCallback(() => {
    if (connecting) return true
    if (access) setStep('Alerts')
    else if (alerts) setStep('Try the record')
    else if (preview) setStep('Welcome')
    else if (onDismiss) onDismiss()
    else return false
    return true
  }, [access, alerts, connecting, onDismiss, preview])

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', back)
    return () => subscription.remove()
  }, [back])

  const changeMonth = useCallback((direction: number) => {
    setTrack((index) => Math.max(0, Math.min(months.length - 1, index + direction)))
    setSelected(undefined)
    setStep('Try the record')
  }, [])

  const play = (moment: WalletEvent) => {
    if (connecting) return
    setSelected(moment)
    setStep('Try the record')
  }
  const playNext = () => {
    if (!preview) return play(event)
    const next = events[events.indexOf(event) + 1]
    if (next) play(next)
    else changeMonth(track + 1 === months.length ? -track : 1)
  }

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.navigation}>
        {!welcome && (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={styles.back}>
            <Icon name="next" size={21} />
          </Pressable>
        )}
        <View
          accessible
          accessibilityLabel={`${step}, step ${steps.indexOf(step) + 1} of ${steps.length}`}
          style={styles.progress}
        >
          {steps.map((name, index) => (
            <View key={name} style={[styles.segment, index <= steps.indexOf(step) && styles.played]} />
          ))}
        </View>
        {onDismiss && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Return to my record"
            onPress={onDismiss}
            disabled={connecting}
            style={styles.close}
          >
            <Icon name="close" color={colors.mute} size={20} />
          </Pressable>
        )}
      </View>
      <View style={styles.body}>
        {alerts ? (
          <View style={styles.preview}>
            <View style={styles.notification}>
              <View style={styles.source}>
                <Icon name="alert" color={colors.mint} size={19} />
                <Text style={styles.listenText}>Rewind</Text>
                <Text style={styles.date}>Sample notification</Text>
              </View>
              <Text style={styles.notificationTitle}>{alert.title}</Text>
              <Text style={styles.date}>{alert.detail}</Text>
            </View>
            <View style={styles.options}>
              {alertExamples.map((item) => (
                <Chip key={item.metric} label={item.metric} selected={alert === item} onPress={() => setAlert(item)} />
              ))}
            </View>
          </View>
        ) : (
          <View pointerEvents={connecting ? 'none' : 'auto'}>
            <Vinyl
              size={size}
              seed="rewind-example"
              month={month}
              events={events}
              day={preview ? Number(event.time.slice(8, 10)) : undefined}
              onDay={(day) => {
                const moment = events.find(({ time }) => Number(time.slice(8, 10)) === day)
                if (moment) play(moment)
              }}
              onTapCenter={playNext}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={preview ? 'Play next sample moment' : 'Play a sample moment'}
              disabled={connecting}
              onPress={playNext}
              style={({ pressed }) => [styles.listen, pressed && styles.dim]}
            >
              <Icon name="play" color={colors.mint} size={16} />
              <Text style={styles.listenText}>{preview ? 'Next moment' : 'Play sample'}</Text>
              <Text style={styles.date}>· {monthLabel(month)}</Text>
            </Pressable>
          </View>
        )}
        <Animated.View
          key={preview ? event.id : step}
          entering={entrance}
          accessibilityLiveRegion="polite"
          style={[styles.copy, compact && styles.tight]}
        >
          {welcome ? (
            <>
              <Text
                accessibilityRole="header"
                style={[styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.06 }]}
              >
                Every wallet{'\n'}has a story.
              </Text>
              <Text style={styles.description}>
                Replay your Solana trades, see how they compare with holding and set alerts for the next move.
              </Text>
            </>
          ) : preview ? (
            <>
              <Text style={styles.eyebrow}>
                {['Sample', dateLabel(event.time), event.venue].filter(Boolean).join('  ·  ')}
              </Text>
              <Text accessibilityRole="header" style={styles.moment}>
                {sampleTitle(event)}
              </Text>
              <Text style={styles.description}>
                Turn the record to move through the month. Each colored mark is a day this wallet was active.
              </Text>
            </>
          ) : alerts ? (
            <>
              <Text accessibilityRole="header" style={styles.moment}>
                When the price comes back.
              </Text>
              <Text style={styles.description}>
                Open a past swap to set an alert at your trade price. Tap Alerts to watch liquidity, holder count or the
                top 10 wallets’ share.
              </Text>
              <Text style={styles.date}>
                Alerts stay on your phone. Android schedules background checks, so notifications can arrive later.
              </Text>
            </>
          ) : (
            <>
              <Text accessibilityRole="header" style={styles.moment}>
                Play your own record.
              </Text>
              <Text style={styles.description}>
                Sign a message to confirm this wallet is yours. No transaction or fees. You can also watch an address.
              </Text>
              {error && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              )}
            </>
          )}
        </Animated.View>
      </View>
      <View style={styles.actions}>
        {access ? (
          <>
            <Button
              label={connecting ? 'Opening wallet…' : 'Connect and sign'}
              icon="wallet"
              onPress={onConnect}
              disabled={connecting}
            />
            <Button label="Paste a public address" onPress={onPaste} kind="quiet" disabled={connecting} />
          </>
        ) : (
          <Button
            label={welcome ? 'Get started' : preview ? 'Explore alerts' : 'Choose a wallet'}
            icon="next"
            onPress={() => setStep(welcome ? 'Try the record' : preview ? 'Alerts' : 'Choose a wallet')}
          />
        )}
        <Pressable
          accessibilityRole="button"
          disabled={connecting}
          onPress={onSkip}
          style={({ pressed }) => [styles.skip, (pressed || connecting) && styles.dim]}
        >
          <Text style={styles.skipText}>Skip and explore the example</Text>
        </Pressable>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  preview: { gap: 20, alignItems: 'center', paddingVertical: 24 },
  notification: {
    width: '100%',
    maxWidth: 420,
    padding: 20,
    borderRadius: 24,
    gap: 8,
    backgroundColor: '#202024',
    borderWidth: 1,
    borderColor: '#35353D',
  },
  source: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 },
  notificationTitle: { fontSize: 21, fontWeight: '600', color: colors.ink, letterSpacing: -0.5 },
  options: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  page: { flexGrow: 1 },
  navigation: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, minHeight: 44 },
  back: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -12,
    transform: [{ rotate: '180deg' }],
  },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  progress: { flexDirection: 'row', flex: 1, gap: 5 },
  segment: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#39393c' },
  played: { backgroundColor: colors.lav },
  body: { flexGrow: 1, justifyContent: 'space-evenly', paddingHorizontal: 22, paddingTop: 6 },
  listen: {
    minHeight: 46,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: 5,
  },
  listenText: { color: colors.mint, fontSize: 13, fontWeight: '500' },
  date: { color: colors.mute, fontSize: 13 },
  copy: { paddingVertical: 18, gap: 11 },
  tight: { paddingVertical: 9, gap: 8 },
  title: { color: colors.ink, fontWeight: '500', letterSpacing: -2.2 },
  moment: { color: colors.ink, fontWeight: '500', letterSpacing: -1.35, fontSize: 32, lineHeight: 37 },
  eyebrow: { color: colors.lav, fontSize: 13, fontWeight: '500', letterSpacing: 0.25 },
  description: { color: colors.mute, fontSize: 16, lineHeight: 23, letterSpacing: -0.18, maxWidth: 420 },
  error: { color: '#FFB8B8', fontSize: 14, lineHeight: 20 },
  actions: {
    paddingHorizontal: 22,
    paddingTop: 13,
    paddingBottom: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  skip: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  skipText: { color: colors.mute, fontSize: 15, textAlign: 'center' },
  dim: { opacity: 0.55 },
})
