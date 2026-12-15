import Clipboard from '@react-native-clipboard/clipboard'
import { isAddress } from '@solana/kit'
import { useState } from 'react'
import { StyleSheet, Text, TextInput } from 'react-native'
import { Button, colors, ui } from '../ui'

// Open any public wallet read-only. The address is checked before it leaves the sheet.
export function PasteSheet({ onOpen }: { onOpen: (address: string, name?: string) => void }) {
  const [input, setInput] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string>()
  const submit = () => {
    const candidate = input.trim()
    if (isAddress(candidate)) onOpen(candidate, name.trim() || undefined)
    else setError('Enter a valid Solana wallet address.')
  }
  const pasteFromClipboard = () =>
    void Clipboard.getString()
      .then((value) => {
        const pasted = value.trim()
        if (!isAddress(pasted)) return setError('Copy a public Solana wallet address and try again.')
        setError(undefined)
        setInput(pasted)
      })
      .catch(() => setError('Clipboard is unavailable. Enter the address manually.'))
  return (
    <>
      <Text style={ui.muted}>
        Add any public Solana Mainnet address. Rewind watches it read-only and cannot sign anything for it.
      </Text>
      <TextInput
        accessibilityLabel="Solana wallet address"
        placeholder="Solana wallet address"
        placeholderTextColor={colors.mute}
        value={input}
        onChangeText={(value) => {
          setInput(value)
          setError(undefined)
        }}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        maxLength={64}
        returnKeyType="go"
        onSubmitEditing={submit}
        style={styles.input}
      />
      <Button label="Paste from clipboard" kind="outline" onPress={pasteFromClipboard} />
      <TextInput
        accessibilityLabel="Wallet name, optional"
        placeholder="Name, optional"
        placeholderTextColor={colors.mute}
        value={name}
        onChangeText={setName}
        maxLength={24}
        returnKeyType="done"
        style={styles.input}
      />
      <Button label="Watch this wallet" onPress={submit} />
      {error && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      )}
    </>
  )
}

const styles = StyleSheet.create({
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
  error: { color: colors.error, fontSize: 14, lineHeight: 20 },
})
