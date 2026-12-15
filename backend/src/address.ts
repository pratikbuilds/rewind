const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

// A Solana address is 32 bytes in base58. Checking the decoded length keeps
// malformed input away from upstream requests without pulling in an SDK.
export function isAddress(value: string) {
  if (value.length < 32 || value.length > 44) return false
  let number = 0n
  for (const character of value) {
    const digit = alphabet.indexOf(character)
    if (digit < 0) return false
    number = number * 58n + BigInt(digit)
  }
  let bytes = 0
  for (; number > 0n; number >>= 8n) bytes++
  for (const character of value) {
    if (character !== '1') break
    bytes++
  }
  return bytes === 32
}
