import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'

export function tick() {
  const feedback =
    Platform.OS === 'android'
      ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Clock_Tick)
      : Haptics.selectionAsync()
  void feedback.catch(() => undefined)
}

// What a replayed moment feels like: the best and worst exits stand out from the rest.
export function feel(moment: 'best' | 'worst' | 'other') {
  if (moment === 'other') return tick()
  const { Success, Error } = Haptics.NotificationFeedbackType
  void Haptics.notificationAsync(moment === 'best' ? Success : Error).catch(() => undefined)
}
