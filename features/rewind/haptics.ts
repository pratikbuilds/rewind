import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'

export function tick() {
  const feedback =
    Platform.OS === 'android'
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Clock_Tick)
      : Haptics.selectionAsync()
  void feedback.catch(() => undefined)
}
