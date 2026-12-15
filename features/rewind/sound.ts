import { createAudioPlayer, type AudioPlayer } from 'expo-audio'
import * as Haptics from 'expo-haptics'
import { swapOutcome, type Asset, type WalletEvent } from '@/shared/rewind-model'
import { tick } from './haptics'

// The replay's sounds. A minor pentatonic scale, so any run of notes is in key.
const sources = {
  notes: [
    require('../../assets/sounds/note-0.wav'),
    require('../../assets/sounds/note-1.wav'),
    require('../../assets/sounds/note-2.wav'),
    require('../../assets/sounds/note-3.wav'),
    require('../../assets/sounds/note-4.wav'),
    require('../../assets/sounds/note-5.wav'),
    require('../../assets/sounds/note-6.wav'),
    require('../../assets/sounds/note-7.wav'),
  ],
  best: require('../../assets/sounds/best.wav'),
  worst: require('../../assets/sounds/worst.wav'),
  crackle: require('../../assets/sounds/crackle.wav'),
}

// Players are made on first use and kept, so a note starts without a gap.
const players = new Map<number, AudioPlayer>()
function player(source: number) {
  let made = players.get(source)
  if (!made) {
    made = createAudioPlayer(source)
    players.set(source, made)
  }
  return made
}

function play(source: number, volume = 1) {
  try {
    const sound = player(source)
    sound.volume = volume
    void sound.seekTo(0).catch(() => undefined)
    sound.play()
  } catch {
    // Sound is decoration. A replay with no audio is still a replay.
  }
}

export type Voice = 'best' | 'worst' | number

// How a moment sounds. A swap's pitch is how it turned out: low for a call
// that aged badly, high for one that aged well. The month's best call is a
// chord and its worst is the needle dragging.
export function voiceOf(event: WalletEvent, assets: Asset[], best?: string, worst?: string): Voice {
  if (event.id === best) return 'best'
  if (event.id === worst) return 'worst'
  const outcome = swapOutcome(event, assets)
  if (outcome) return Math.max(0, Math.min(7, Math.round(3.5 + Math.max(-100, Math.min(100, outcome.percent)) / 28.6)))
  return { receive: 5, send: 2, stake: 4, swap: 3 }[event.kind]
}

// Plays a moment and lets the hand feel it too.
export function sound(voice: Voice, audible: boolean) {
  if (voice === 'best' || voice === 'worst') {
    void Haptics.notificationAsync(
      voice === 'best' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
    ).catch(() => undefined)
    if (audible) play(sources[voice])
    return
  }
  tick()
  if (audible) play(sources.notes[voice], 0.9)
}

// Surface noise under the replay while it plays.
export function crackle(on: boolean) {
  try {
    if (!on && !players.has(sources.crackle)) return
    const noise = player(sources.crackle)
    noise.loop = true
    noise.volume = 0.16
    if (on) noise.play()
    else noise.pause()
  } catch {
    // See play().
  }
}
