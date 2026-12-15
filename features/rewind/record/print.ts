import type { ActivityKind, WalletEvent } from '@/shared/rewind-model'

export const waveColors: Record<ActivityKind, string> = {
  swap: '#e6e1f7',
  receive: '#77ffd4',
  send: '#a49bf8',
  stake: '#c9b2ff',
}

// Keep the print and the waveform identical on every visit to a record.
export function randomSequence(seed: string) {
  let n = 331
  for (const ch of seed) n = (Math.imul(31, n) + ch.charCodeAt(0)) | 0
  return () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296
}

// A record's grooves and label as an SVG, to lay over the blank vinyl where
// React Native views can't be drawn. It has to match RecordFace: the same
// 1000-unit square, and the same random numbers in the same order.
export function recordSvg({
  seed,
  month,
  events,
  name,
  genesis,
}: {
  seed: string
  month: string
  events: WalletEvent[]
  name: string
  genesis: boolean
}) {
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
  const byDay = Array.from({ length: days }, (): WalletEvent[] => [])
  for (const event of events) if (event.time.startsWith(month)) byDay[Number(event.time.slice(8, 10)) - 1]?.push(event)
  const sector = (2 * Math.PI) / days
  const paper = genesis ? '#74ECC7' : '#c6b2ff'
  const shapes: string[] = []
  const bar = (angle: number, distance: number, width: number, height: number, fill: string, opacity: number) => {
    const x = 500 + Math.sin(angle) * distance
    const y = 500 - Math.cos(angle) * distance
    shapes.push(
      `<rect x="${(x - width / 2).toFixed(1)}" y="${(y - height / 2).toFixed(1)}" width="${width.toFixed(1)}" height="${height.toFixed(1)}" fill="${fill}" fill-opacity="${opacity.toFixed(2)}" transform="rotate(${((angle * 180) / Math.PI).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`,
    )
  }
  const random = randomSequence(seed + month)
  byDay.forEach((list, day) => {
    const start = sector * day
    if (!list.length) return bar(start + sector / 2, 234, sector * 213, 2, '#ffffff', 0.27)
    const peak = Math.min(184, 55 + list.length * 34)
    for (let i = 0; i < 16; i++) {
      const height = peak * (0.42 + 0.55 * Math.sin((i * Math.PI) / 16)) * (0.65 + random() * 0.43)
      const { kind } = list[Math.floor((i * list.length) / 16)]
      // A little wider than in the app, so the lines survive at widget size.
      bar(start + (sector * (i + 1)) / 17, 234 + height / 2, 4, height, waveColors[kind], 0.76 + random() * 0.24)
    }
  })
  const circle = (radius: number, fill: string) =>
    shapes.push(`<circle cx="500" cy="500" r="${radius}" fill="${fill}"/>`)
  circle(164, paper)
  const letters = (text: string, bottom: boolean) =>
    Array.from(text).forEach((char, index) => {
      const tilt = ((index - (text.length - 1) / 2) * 1.92 * (bottom ? -1 : 1)) / text.length
      const angle = tilt + (bottom ? Math.PI : 0)
      const x = 500 + Math.sin(angle) * 135
      const y = 500 - Math.cos(angle) * 135
      const safe = char.replace(/[&<>]/g, (mark) => `&#${mark.charCodeAt(0)};`)
      shapes.push(
        `<text x="${x.toFixed(1)}" y="${(y + 7).toFixed(1)}" font-family="monospace" font-weight="bold" font-size="22" text-anchor="middle" fill="#19161d" transform="rotate(${((tilt * 180) / Math.PI).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})">${safe}</text>`,
      )
    })
  letters(name.toUpperCase(), false)
  letters(genesis ? 'GENESIS' : 'REWIND', true)
  // The wallet's mark: four random columns, mirrored.
  const mark = randomSequence(seed)
  const cell = 146 / 7
  for (let index = 0; index < 28; index++) {
    const col = index % 4
    const row = Math.floor(index / 4)
    if (mark() <= 0.49 && !(col === 2 && row === 3)) continue
    for (const x of col === 3 ? [col] : [col, 6 - col])
      shapes.push(
        `<rect x="${(427 + x * cell).toFixed(1)}" y="${(427 + row * cell).toFixed(1)}" width="21.2" height="21.2" fill="#19161d"/>`,
      )
  }
  circle(15, paper)
  circle(10, '#0a0a0a')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">${shapes.join('')}</svg>`
}

// What a record's label says: a short name, or the ends of the address.
export const labelName = (seed: string, name?: string) =>
  seed === 'rewind-example'
    ? 'EXAMPLE'
    : name && name.length <= 16
      ? name
      : seed.length > 10
        ? seed.slice(0, 4) + '…' + seed.slice(-4)
        : seed
