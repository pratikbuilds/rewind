import * as SplashScreen from 'expo-splash-screen'
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, G, Path } from 'react-native-svg'
import { scheduleOnRN } from 'react-native-worklets'
import { colors } from './ui'

// Long enough to read the line, short enough not to feel like waiting.
const hold = 1300
// A slow wallet doesn't hold the door shut for ever.
const limit = 8000

// The mark: ten steps climbing round the label, the last three in mint.
const point = (radius: number, degrees: number) => {
  const angle = (degrees * Math.PI) / 180
  return `${(256 + radius * Math.sin(angle)).toFixed(1)} ${(256 - radius * Math.cos(angle)).toFixed(1)}`
}
const climb = Array.from({ length: 10 }, (_, i) => {
  const from = i * 36 + 5
  const to = (i + 1) * 36 - 5
  const outer = 132 + (94 * i) / 9
  return {
    fill: i >= 7 ? colors.mint : colors.lav,
    d: `M${point(104, from)}L${point(outer, from)}A${outer} ${outer} 0 0 1 ${point(outer, to)}L${point(104, to)}A104 104 0 0 0 ${point(104, from)}Z`,
  }
})
const steps = ['Reading your wallet', 'Pricing every move with CoinGecko', 'Pressing the record', 'Dropping the needle']

// One step of the mark. A dip in brightness travels down the steps, tallest
// first, so the record looks like it is winding back. All rest between turns.
function Step({ fill, d, order }: { fill: string; d: string; order: number }) {
  const dip = useSharedValue(0)
  useEffect(() => {
    dip.set(
      withDelay(
        500 + order * 80,
        withRepeat(
          withSequence(
            withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) }),
            withTiming(0, { duration: 460, easing: Easing.inOut(Easing.cubic) }),
            withDelay(700, withTiming(0, { duration: 0 })),
          ),
          -1,
        ),
      ),
    )
  }, [order, dip])
  const glow = useAnimatedStyle(() => ({ opacity: 1 - dip.value * 0.72 }))
  return (
    <Animated.View style={[styles.step, glow]}>
      <Svg width={200} height={200} viewBox="0 0 512 512">
        <G transform="translate(256 256) scale(0.8) translate(-256 -256)">
          <Path fill={fill} stroke={fill} strokeWidth={9} strokeLinejoin="round" d={d} />
        </G>
      </Svg>
    </Animated.View>
  )
}

// The opening screen. It sits exactly over the system splash, so the mark
// never jumps: the name and line fade in beneath it, the steps wind back while
// the record loads, then the whole screen fades into the app.
export function Launch({ ready }: { ready: boolean }) {
  const [held, setHeld] = useState(false)
  const [late, setLate] = useState(false)
  const [gone, setGone] = useState(false)
  const [step, setStep] = useState(0)
  const opacity = useSharedValue(1)
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }))

  useEffect(() => {
    const timer = setTimeout(() => setHeld(true), hold)
    const cap = setTimeout(() => setLate(true), limit)
    const turn = setInterval(() => setStep((now) => Math.min(now + 1, steps.length - 1)), 1500)
    return () => {
      clearTimeout(timer)
      clearTimeout(cap)
      clearInterval(turn)
    }
  }, [])
  useEffect(() => {
    if (!held || !(ready || late)) return
    opacity.set(
      withTiming(0, { duration: 380 }, () => {
        'worklet'
        scheduleOnRN(setGone, true)
      }),
    )
  }, [ready, held, late, opacity])

  if (gone) return null
  return (
    <Animated.View
      style={[styles.screen, fade]}
      onLayout={() => void SplashScreen.hideAsync()}
      accessibilityLabel="Rewind. Your wallet's history, on record. Loading."
      accessible
    >
      {/* Drawn rather than loaded, so it is there on the first frame. */}
      <View style={styles.mark}>
        {climb.map((step, i) => (
          <Step key={i} {...step} order={climb.length - 1 - i} />
        ))}
        <Svg width={200} height={200} viewBox="0 0 512 512">
          <G transform="translate(256 256) scale(0.8) translate(-256 -256)">
            <Circle cx={256} cy={256} r={74} fill={colors.lav} />
            <Circle cx={256} cy={256} r={13} fill={colors.background} />
          </G>
        </Svg>
      </View>
      <Animated.View entering={FadeIn.delay(150).duration(450)} style={styles.words}>
        <Text style={styles.name}>rewind</Text>
        <Text style={styles.line}>Your wallet’s history, on record.</Text>
      </Animated.View>
      <View style={styles.status}>
        <Animated.Text
          key={step}
          entering={FadeIn.duration(350)}
          exiting={FadeOut.duration(200)}
          style={styles.caption}
        >
          {steps[step].toUpperCase()}
        </Animated.Text>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  screen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { width: 200, height: 200 },
  step: { position: 'absolute', top: 0, left: 0 },
  words: { position: 'absolute', top: '50%', marginTop: 78, alignItems: 'center', gap: 6 },
  name: { color: colors.ink, fontSize: 34, fontWeight: '700', letterSpacing: -1.4 },
  line: { color: colors.mute, fontSize: 15 },
  status: { position: 'absolute', bottom: 72, left: 0, right: 0, height: 20, alignItems: 'center' },
  caption: { position: 'absolute', color: colors.lav, fontSize: 11, fontWeight: '600', letterSpacing: 1.6 },
})
