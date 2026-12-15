import { useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { usdValue } from '@/shared/rewind-model'
import { maxName, maxWallets } from '../data/preferences'
import { useWalletValues } from '../data/queries'
import { Button, colors, copy, Credit, PixelAvatar, Row, ui } from '../ui'
import { RoleBadge, WalletRow, type ListedWallet } from './WalletSheet'

type WalletsSheetProps = {
  wallets: ListedWallet[]
  connecting: boolean
  onOpen: (wallet: ListedWallet) => void
  onConnect: () => void
  onWatch: () => void
  onExample: () => void
  onWalkthrough: () => void
  onTools?: () => void
}

// Every wallet Rewind keeps, split by whose it is: the one connected through
// the wallet app, and the ones only watched.
export function WalletsSheet(props: WalletsSheetProps) {
  const { wallets } = props
  const values = useWalletValues(wallets.map((wallet) => wallet.address))
  const counted = wallets.filter((wallet) => values[wallet.address] !== undefined)
  const total = counted.reduce((sum, wallet) => sum + values[wallet.address]!, 0)
  const connected = wallets.find((wallet) => wallet.connected)
  const watching = wallets.filter((wallet) => !wallet.connected)
  const row = (wallet: ListedWallet) => (
    <WalletRow
      key={wallet.address}
      wallet={wallet}
      right={values[wallet.address] === undefined ? undefined : usdValue(values[wallet.address]!)}
      onPress={() => props.onOpen(wallet)}
    />
  )
  return (
    <>
      {wallets.length > 0 && (
        <View style={styles.total}>
          <Text style={styles.amount}>{counted.length ? usdValue(total) : '—'}</Text>
          <Text style={ui.muted}>
            {counted.length === wallets.length
              ? `Held now across ${wallets.length} ${wallets.length === 1 ? 'wallet' : 'wallets'}`
              : `Held now · ${counted.length} of ${wallets.length} wallets counted`}
          </Text>
          {counted.length > 0 && <Credit />}
        </View>
      )}

      <Text style={ui.section}>Connected</Text>
      {connected ? (
        row(connected)
      ) : (
        <>
          <Text style={ui.muted}>
            No wallet connected. Connect to mark a wallet as yours. Rewind only asks it to sign in and never moves
            funds.
          </Text>
          <Button
            label={props.connecting ? 'Opening wallet…' : 'Connect and sign'}
            icon="wallet"
            disabled={props.connecting}
            onPress={props.onConnect}
          />
        </>
      )}

      <Text style={ui.section}>Watching</Text>
      {watching.length ? (
        watching.map(row)
      ) : (
        <Text style={ui.muted}>Add any public Solana address to follow it read-only.</Text>
      )}
      {wallets.length < maxWallets ? (
        <Button label="Watch an address" kind="outline" icon="add" onPress={props.onWatch} />
      ) : (
        <Text style={ui.muted}>Rewind keeps up to {maxWallets} wallets. Remove one to add another.</Text>
      )}

      <Text style={ui.section}>More</Text>
      <Row
        icon="record"
        title="Example wallet"
        caption="Sample activity, to see how Rewind works."
        onPress={props.onExample}
      />
      <Row icon="play" title="Replay onboarding" caption="Learn to spin the record." onPress={props.onWalkthrough} />
      {props.onTools && <Row icon="wallet" title="Wallet and network tools" onPress={props.onTools} />}
    </>
  )
}

type WalletDetailProps = {
  wallet: ListedWallet
  value?: number
  onShow: () => void
  onRename: (name: string) => void
  onRemove: () => void
  onDisconnect: () => void
}

// One wallet: what it is to Rewind, its name, and the ways to drop it.
export function WalletDetailSheet({ wallet, onShow, onRename, onRemove, onDisconnect }: WalletDetailProps) {
  const [name, setName] = useState(wallet.name ?? '')
  const save = () => name.trim() !== (wallet.name ?? '') && onRename(name)
  return (
    <>
      <View style={styles.identity}>
        <PixelAvatar seed={wallet.address} size={56} />
        <RoleBadge connected={wallet.connected} />
      </View>
      <Text style={ui.muted}>
        {wallet.connected
          ? 'Signed in with your wallet app. Rewind can ask it to sign in, never to move funds.'
          : 'Added by address. Rewind reads its public history and cannot sign anything for it.'}
      </Text>
      <Text style={ui.label}>NAME</Text>
      <TextInput
        accessibilityLabel="Wallet name"
        placeholder="Trading, savings, a friend…"
        placeholderTextColor={colors.mute}
        value={name}
        onChangeText={setName}
        onBlur={save}
        onSubmitEditing={save}
        maxLength={maxName}
        returnKeyType="done"
        style={styles.input}
      />
      <Text style={ui.label}>ADDRESS</Text>
      <Row title={wallet.address} trailing="copy" onPress={() => copy(wallet.address)} />
      {!wallet.showing && (
        <Button
          label="Show this wallet"
          onPress={() => {
            save()
            onShow()
          }}
        />
      )}
      {wallet.connected ? (
        <>
          <Button label="Disconnect" kind="outline" onPress={onDisconnect} />
          <Text style={ui.muted}>Disconnecting keeps this wallet in your list as a watched address.</Text>
        </>
      ) : (
        <Button label="Remove from Rewind" kind="outline" onPress={onRemove} />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  total: { gap: 2, marginBottom: 4 },
  amount: { color: colors.ink, fontSize: 36, fontWeight: '500', letterSpacing: -1.4, fontVariant: ['tabular-nums'] },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: {
    minHeight: 51,
    color: colors.ink,
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 10,
    padding: 11,
    fontSize: 15,
  },
})
