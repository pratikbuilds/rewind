import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { colors, Icon, PixelAvatar } from './ui'

type HeaderProps = {
  // Hidden during onboarding, when there is no record to switch from.
  wallet?: { seed: string; label: string; mode?: string; connected?: boolean; hint: string }
  onWallet: () => void
  onAlerts: () => void
  // Alerts that were reached and are still listed.
  reached: number
}

// Brand on the left. On the right, whose record this is, and alerts.
export function Header({ wallet, onWallet, onAlerts, reached }: HeaderProps) {
  return (
    <View style={styles.header}>
      <View style={styles.logo}>
        <Image source={require('../../assets/images/rewind-mark.png')} style={styles.mark} />
        <Text style={styles.wordmark}>rewind</Text>
      </View>
      {wallet && (
        <View style={styles.tools}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Switch wallet"
            accessibilityHint={wallet.hint}
            onPress={onWallet}
            style={styles.chip}
          >
            <PixelAvatar seed={wallet.seed} size={28} />
            <View style={styles.name}>
              <Text style={styles.label} numberOfLines={1}>
                {wallet.label}
              </Text>
              {wallet.mode && (
                <Text numberOfLines={1} style={[styles.mode, wallet.connected && styles.connected]}>
                  {wallet.mode}
                </Text>
              )}
            </View>
            <Icon name="down" color={colors.mute} size={16} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={reached ? `Alerts, ${reached} hit` : 'Alerts'}
            onPress={onAlerts}
            style={styles.action}
          >
            <Icon name="alert" size={18} color={colors.lav} />
            <Text style={styles.alertLabel}>{reached ? reached + ' new' : 'Alerts'}</Text>
          </Pressable>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    justifyContent: 'space-between',
    alignItems: 'center',
    flexDirection: 'row',
    paddingHorizontal: 22,
    minHeight: 60,
    gap: 8,
  },
  logo: { alignItems: 'center', flexDirection: 'row', gap: 7 },
  mark: { width: 26, height: 26 },
  wordmark: { color: colors.ink, fontWeight: '600', fontSize: 24, letterSpacing: -1.3 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  chip: { minHeight: 44, gap: 7, alignItems: 'center', flexDirection: 'row', flexShrink: 1 },
  name: { flexShrink: 1 },
  label: { color: colors.ink, fontSize: 15, fontWeight: '500' },
  mode: { color: colors.mute, fontSize: 11 },
  connected: { color: colors.mint },
  action: { flexDirection: 'row', gap: 4, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  alertLabel: { color: colors.lav, fontSize: 14, fontWeight: '600' },
})
