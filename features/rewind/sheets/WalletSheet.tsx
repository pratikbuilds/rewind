import { StyleSheet, Text, View } from 'react-native'
import { shortAddress } from '@/shared/rewind-model'
import { colors, PixelAvatar, Row } from '../ui'

// A wallet in the list, with what Rewind knows about it right now.
export type ListedWallet = {
  address: string
  name?: string
  // Signed in through the wallet app. Every other wallet is only watched.
  connected: boolean
  showing: boolean
}

export const walletName = ({ name, address }: Pick<ListedWallet, 'name' | 'address'>) => name ?? shortAddress(address)

// Says whose wallet this is: connected through the wallet app, or only watched.
export function RoleBadge({ connected }: { connected: boolean }) {
  return (
    <View style={[styles.badge, connected && styles.badgeOn]}>
      <Text style={[styles.badgeText, connected && styles.badgeTextOn]}>{connected ? 'Connected' : 'Watching'}</Text>
    </View>
  )
}

export function WalletRow({
  wallet,
  right,
  onPress,
  trailing,
}: {
  wallet: ListedWallet
  right?: string
  onPress: () => void
  trailing?: 'check' | 'next' | null
}) {
  return (
    <Row
      title={walletName(wallet)}
      caption={wallet.name ? shortAddress(wallet.address) : undefined}
      right={
        <View style={styles.right}>
          {right && <Text style={styles.value}>{right}</Text>}
          <RoleBadge connected={wallet.connected} />
        </View>
      }
      trailing={trailing}
      onPress={onPress}
    >
      <PixelAvatar seed={wallet.address} size={40} />
    </Row>
  )
}

type WalletSheetProps = {
  wallets: ListedWallet[]
  example: boolean
  connecting: boolean
  // Whether a wallet app session exists. Only one can at a time.
  hasConnected: boolean
  onShow: (wallet: ListedWallet) => void
  onConnect: () => void
  onWatch: () => void
  onExample: () => void
  // Absent before the first wallet is chosen, when there is nothing to manage.
  onManage?: () => void
}

// The quick switcher: pick which wallet's record is on screen, or add one.
export function WalletSheet(props: WalletSheetProps) {
  return (
    <>
      {props.wallets.map((wallet) => (
        <WalletRow
          key={wallet.address}
          wallet={wallet}
          trailing={wallet.showing ? 'check' : null}
          onPress={() => props.onShow(wallet)}
        />
      ))}
      {!props.hasConnected && (
        <Row
          icon="wallet"
          title={props.connecting ? 'Opening wallet…' : 'Connect and sign'}
          caption="Sign in with your wallet app. Rewind never moves funds."
          onPress={props.onConnect}
        />
      )}
      <Row
        icon="add"
        title="Watch an address"
        caption="Follow any public Solana wallet, read-only."
        onPress={props.onWatch}
      />
      <Row
        icon="record"
        title="Example wallet"
        caption="Sample activity, to see how Rewind works."
        trailing={props.example ? 'check' : null}
        onPress={props.onExample}
      />
      {props.onManage && (
        <Row
          icon="settings"
          title="Manage wallets"
          caption="Rename, remove, connect or disconnect."
          onPress={props.onManage}
        />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  right: { alignItems: 'flex-end', gap: 4 },
  value: { color: colors.ink, fontSize: 15, fontWeight: '500', fontVariant: ['tabular-nums'] },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: colors.panel },
  badgeOn: { backgroundColor: 'rgba(116, 236, 199, 0.14)' },
  badgeText: { color: colors.mute, fontSize: 11, fontWeight: '600' },
  badgeTextOn: { color: colors.mint },
})
