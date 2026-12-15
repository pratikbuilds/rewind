import Clipboard from '@react-native-clipboard/clipboard'
import { isAddress } from '@solana/kit'
import { useEffect, useState } from 'react'
import { Keyboard, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native'
import Animated, { Easing, FadeIn, FadeOut, useSharedValue, withTiming } from 'react-native-reanimated'
import { plural, shortAddress, skrName, usdValue } from '@/shared/rewind-model'
import { maxName } from '../data/preferences'
import { useHoldings, useSkrOwner } from '../data/queries'
import { tick } from '../haptics'
import { Pressing } from '../record/pressing'
import { RecordFace } from '../record/RecordFace'
import { Button, colors, Icon, ui } from '../ui'
import { walletName, type ListedWallet } from './WalletSheet'

// The label of the wallet on screen must not print on someone else's record.
const plain = { genesis: false }

// A record with no label until there is a wallet to print on it. Every wallet
// has its own mark, so the label is also a check that the address is right.
function Blank({ address, size }: { address?: string; size: number }) {
  const [month] = useState(() => new Date().toISOString().slice(0, 7))
  const rotation = useSharedValue(0)
  useEffect(() => {
    if (!address) return
    tick()
    rotation.set(withTiming(rotation.get() + 2 * Math.PI, { duration: 1100, easing: Easing.out(Easing.cubic) }))
  }, [address, rotation])
  const label = size * 0.33
  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }}>
      <Pressing.Provider value={plain}>
        <RecordFace size={size} seed={address ?? 'rewind'} month={month} events={[]} rotation={rotation} />
      </Pressing.Provider>
      {!address && (
        <Animated.View
          entering={FadeIn.duration(200)}
          exiting={FadeOut.duration(450)}
          style={[
            styles.label,
            { width: label, height: label, borderRadius: label, top: (size - label) / 2, left: (size - label) / 2 },
          ]}
        >
          <View style={styles.hole} />
        </Animated.View>
      )}
    </View>
  )
}

// What the wallet holds, as a second check that this is the one that was meant.
function Holds({ address }: { address: string }) {
  const { data, isPending, isError } = useHoldings({ address, example: false })
  if (isError) return <Text style={styles.holds}>Ready to watch.</Text>
  if (isPending) return <Text style={styles.holds}>Looking up what it holds…</Text>
  if (!data.holdings.length) return <Text style={styles.holds}>This wallet is empty right now.</Text>
  return (
    <Text style={styles.holds}>
      Holds {data.totalUsd !== undefined && <Text style={styles.value}>{usdValue(data.totalUsd)}</Text>}
      {data.totalUsd !== undefined && ' in '}
      {plural(data.holdings.length, 'token')}
    </Text>
  )
}

// The text once typing has paused, so a half-typed name isn't looked up.
function useSettled(text: string | undefined) {
  const [settled, setSettled] = useState(text)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), 350)
    return () => clearTimeout(timer)
  }, [text])
  return settled === text ? text : undefined
}

// Open any public wallet read-only, by its address or .skr name. Both are checked before they leave the sheet.
export function PasteSheet({
  wallets,
  onOpen,
}: {
  wallets: ListedWallet[]
  onOpen: (address: string, name?: string) => void
}) {
  const [input, setInput] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string>()
  const window = useWindowDimensions()
  // The record makes room while typing, so both fields stay above the keyboard.
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true))
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false))
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [])
  const candidate = input.trim()
  const skr = skrName(candidate)
  const owner = useSkrOwner(useSettled(skr))
  const address = isAddress(candidate) ? (candidate as string) : skr ? (owner.data ?? undefined) : undefined
  const saved = wallets.find((wallet) => wallet.address === address)

  const change = (value: string) => {
    setInput(value)
    setError(undefined)
  }
  const submit = () => {
    if (address) onOpen(address, saved ? undefined : name.trim() || undefined)
    else if (!skr) setError('That isn’t a wallet address or .skr domain.')
    else if (owner.isError) void owner.refetch()
  }
  const paste = () =>
    void Clipboard.getString()
      .then((value) => {
        const pasted = value.trim()
        if (!isAddress(pasted) && !skrName(pasted)) return setError('Copy a wallet address or .skr domain first.')
        change(pasted)
      })
      .catch(() => setError('Couldn’t read your clipboard. Type it instead.'))

  return (
    <View style={styles.page}>
      <Blank address={address} size={Math.min(300, window.width - 100, window.height * (typing ? 0.2 : 0.34))} />

      <View>
        <View style={[styles.field, !!error && styles.fieldError]}>
          <TextInput
            accessibilityLabel="Wallet address or .skr domain"
            placeholder="Wallet address or .skr domain"
            placeholderTextColor={colors.mute}
            value={input}
            onChangeText={change}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            maxLength={64}
            returnKeyType="go"
            onSubmitEditing={submit}
            style={[styles.input, !!input && !skr && styles.address]}
          />
          {!!input && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear address"
              onPress={() => change('')}
              style={styles.clear}
            >
              <Icon name="close" color={colors.mute} size={19} />
            </Pressable>
          )}
        </View>
        <View accessibilityLiveRegion="polite" style={styles.status}>
          {error ? (
            <Text style={[styles.holds, { color: colors.error }]}>{error}</Text>
          ) : saved ? (
            <Text style={styles.holds}>Already in your wallets as {walletName(saved)}.</Text>
          ) : address ? (
            <>
              {skr && <Text style={styles.holds}>{shortAddress(address)}</Text>}
              <Holds address={address} />
            </>
          ) : skr && owner.isError ? (
            <Text style={styles.holds}>Couldn’t look that up. Check your internet.</Text>
          ) : skr && owner.data === null ? (
            <Text style={styles.holds}>Nobody has {skr} yet. Check the spelling.</Text>
          ) : skr ? (
            <Text style={styles.holds}>Looking up {skr}…</Text>
          ) : null}
        </View>
      </View>

      {address && !saved && (
        <Animated.View entering={FadeIn.duration(250)} style={styles.name}>
          <Text style={ui.text}>Name</Text>
          <TextInput
            accessibilityLabel="Wallet name, optional"
            placeholder="Optional"
            placeholderTextColor={colors.mute}
            value={name}
            onChangeText={setName}
            maxLength={maxName}
            returnKeyType="done"
            style={styles.nameInput}
          />
        </Animated.View>
      )}

      <View style={styles.actions}>
        {address ? (
          <Button label={saved ? 'Open wallet' : 'Watch wallet'} onPress={submit} />
        ) : skr && owner.isError ? (
          <Button label="Try again" onPress={submit} />
        ) : (
          <Button label="Paste" icon="paste" onPress={paste} />
        )}
        <Text style={styles.note}>Just looking. Nothing can be signed or moved.</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, gap: 20, paddingTop: 10 },
  label: { position: 'absolute', backgroundColor: '#34323C', alignItems: 'center', justifyContent: 'center' },
  hole: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.background },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
  },
  fieldError: { borderColor: colors.error },
  input: {
    flex: 1,
    color: colors.ink,
    fontFamily: 'sans-serif',
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  address: { fontFamily: 'monospace', fontSize: 14 },
  clear: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  status: { minHeight: 32, paddingTop: 10, paddingHorizontal: 4 },
  holds: { color: colors.mute, fontSize: 14, lineHeight: 20 },
  value: { color: colors.ink, fontWeight: '600', fontVariant: ['tabular-nums'] },
  name: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  nameInput: { flex: 1, minHeight: 52, color: colors.ink, fontSize: 15, textAlign: 'right' },
  actions: { marginTop: 'auto', gap: 10 },
  note: { color: colors.mute, fontSize: 13, textAlign: 'center' },
})
