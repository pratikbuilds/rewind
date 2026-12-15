import { Pressable, StyleSheet, Text, View } from 'react-native'
import {
  alertProgress,
  alertTitle,
  dateLabel,
  metricLabel,
  percentChange,
  percentLabel,
  type Alert,
} from '@/shared/rewind-model'
import { colors, Icon, TokenIcon } from '../ui'

// How far the live figure still is from the target, in the unit the person set it in.
function distance(alert: Alert, value: number) {
  if (alert.metric === 'top10') return `${Number(Math.abs(alert.target - value).toFixed(1))} points away`
  const change = percentChange(value, alert.target)
  return change === undefined ? undefined : `${percentLabel(Math.abs(change)).slice(1)} away`
}

// One alert. While it waits it shows the live figure and how close it is.
// Once reached it says when, and offers to watch the same level again.
export function AlertRow({
  alert,
  value,
  token,
  onPress,
  onRemove,
  onRearm,
}: {
  alert: Alert
  // The live figure for the alert's metric, when it has loaded.
  value?: number
  // Show whose alert this is. Left out where the token is already on screen.
  token?: boolean
  onPress?: () => void
  onRemove: () => void
  onRearm: () => void
}) {
  const reached = !!alert.firedAt
  const progress = reached ? 1 : alert.past ? undefined : alertProgress(alert, value)
  const caption = reached
    ? `Hit ${metricLabel(alert.metric, alert.firedValue)} · ${dateLabel(alert.firedAt!)}, ${alert.firedAt!.slice(11, 16)} UTC`
    : value === undefined
      ? 'Getting the latest number…'
      : alert.past
        ? `Now ${metricLabel(alert.metric, value)} · Already past this. We’ll ping you next time it crosses.`
        : [`Now ${metricLabel(alert.metric, value)}`, distance(alert, value)].filter(Boolean).join(' · ')
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {token ? (
        <TokenIcon asset={alert} size={40} />
      ) : (
        <View style={styles.tile}>
          <Icon name={reached ? 'check' : 'alert'} color={reached ? colors.mint : colors.lav} size={21} />
        </View>
      )}
      <View style={styles.text}>
        <Text style={styles.title}>{alertTitle(alert)}</Text>
        <Text style={styles.caption}>{caption}</Text>
        {alert.reason && <Text style={styles.reason}>{alert.reason}</Text>}
        {progress !== undefined && (
          <View style={styles.track} accessible={false}>
            <View
              style={[
                styles.travelled,
                { width: `${Math.max(3, progress * 100)}%`, backgroundColor: reached ? colors.mint : colors.lav },
              ]}
            />
          </View>
        )}
        {reached && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Run it back, set this alert again"
            hitSlop={10}
            onPress={onRearm}
            style={styles.again}
          >
            <Icon name="refresh" color={colors.lav} size={15} />
            <Text style={styles.againLabel}>Run it back</Text>
          </Pressable>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove alert, ${alertTitle(alert)}`}
        onPress={onRemove}
        style={styles.remove}
      >
        <Icon name="close" color={colors.mute} size={18} />
      </Pressable>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 13,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  pressed: { opacity: 0.55 },
  tile: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.panel,
  },
  text: { flex: 1, gap: 3 },
  title: { color: colors.ink, fontSize: 16, fontWeight: '500', letterSpacing: -0.35 },
  caption: { color: colors.mute, fontSize: 13, lineHeight: 17, fontVariant: ['tabular-nums'] },
  reason: { color: colors.lav, fontSize: 13, lineHeight: 17 },
  track: { height: 3, borderRadius: 2, backgroundColor: colors.line, marginTop: 6, overflow: 'hidden' },
  travelled: { height: 3, borderRadius: 2 },
  again: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingTop: 6 },
  againLabel: { color: colors.lav, fontSize: 14, fontWeight: '500' },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12, marginTop: -4 },
})
