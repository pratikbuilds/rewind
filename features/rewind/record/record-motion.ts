// One full turn of the record is one month. Each day owns an equal sector,
// and the day resting under the needle at the top is the one being read.
const turn = 2 * Math.PI

// Ignore the spindle, where a tiny motion can produce a half-turn. The
// shortest angular path also handles crossing the -π/π seam in either direction.
export function turnDelta(x: number, y: number, nextX: number, nextY: number, radius: number) {
  'worklet'
  if (Math.min(Math.hypot(x, y), Math.hypot(nextX, nextY)) < radius * 0.18) return 0
  const cross = x * nextY - y * nextX
  const dot = x * nextX + y * nextY
  return Math.atan2(cross, dot)
}

export function dayUnderNeedle(rotation: number, days: number) {
  'worklet'
  const position = -rotation / turn
  return 1 + (Math.floor((position - Math.floor(position)) * days) % days)
}

// The rotation that centres a day under the needle, by the shortest way
// round from wherever the record currently sits.
export function restAngle(day: number, days: number, near = 0) {
  'worklet'
  const target = -((day - 0.5) / days) * turn
  return target + Math.round((near - target) / turn) * turn
}

export function dayAtPoint(x: number, y: number, radius: number, rotation: number, days: number) {
  'worklet'
  const distance = Math.hypot(x, y) / radius
  if (distance < 0.435 || distance > 0.985) return 0
  const position = (Math.atan2(x, -y) - rotation) / turn
  return 1 + Math.floor((position - Math.floor(position)) * days)
}

// Marks act as detents: a released turn comes to rest on the nearest day
// with activity, measured around the circle. A quiet month rests anywhere.
export function nearestActiveDay(day: number, active: number[], days: number) {
  'worklet'
  let best = day
  let gap = Infinity
  for (const candidate of active) {
    const apart = Math.abs(candidate - day)
    const around = Math.min(apart, days - apart)
    if (around < gap) {
      gap = around
      best = candidate
    }
  }
  return best
}
