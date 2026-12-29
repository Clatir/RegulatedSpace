/** The lines of a recording's chart. Each measure has its own panel and its own scale: never two on one axis. */
import { formatNumber } from '@shared/format'
import { gameFrames, type Still } from '@shared/game-frames'
import type { Recording, RecordingSample } from '@shared/slow'

const GB = 1024 ** 3

export interface Series {
  id: 'frames' | 'cpu' | 'memory' | 'disk' | 'gpu' | 'interrupts'
  name: string
  /** The name over a narrow column of numbers. */
  short: string
  /** null = it could not be read then: a gap in the line, never a zero. */
  values: (number | null)[]
  /** The top of the panel's scale; it starts at zero. */
  max: number
  /** Values above the scale touch its edge, and that is said. */
  cut?: true
  write: (value: number | null) => string
}

const mean = (v: number[]): number => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0)
const percent = (n: number): string => `${formatNumber(Math.round(n))}%`

/**
 * The longest time without a new frame that each reading met; null = the game showed none then. A long frame counts in every
 * reading it lasts through, so a still picture is a plateau and not a hole.
 */
export function longestFrames(samples: readonly { t: number }[], stills: readonly Still[]): (number | null)[] {
  const out: (number | null)[] = samples.map(() => null)
  if (!samples.length) return out
  for (const { from, to, ms } of stills) {
    // The first reading that ends at or after the beginning of the frame, and on to the one that holds its end.
    for (let i = firstFrom(samples, from); i < samples.length; i++) {
      out[i] = Math.max(out[i] ?? 0, ms)
      if (samples[i]!.t >= to) break
    }
  }
  return out
}

const firstFrom = (samples: readonly { t: number }[], t: number): number => {
  let lo = 0
  let hi = samples.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (samples[mid]!.t < t) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** One loading screen of seconds would press every stutter flat: the scale ends well above the usual. */
const FRAME_SCALE = { least: 50, most: 250 }

export function series(r: Recording): Series[] {
  const of = (get: (s: RecordingSample) => number) => r.samples.map(get)
  const disk = of((s) => Math.max(0, ...s.disks.map((d) => d.msPerIo)))
  const interrupts = of((s) => s.interrupts)
  const known = (write: (n: number) => string) => (n: number | null) => (n === null ? 'nie wiadomo' : write(n))
  const top = (v: number[], least: number) => v.reduce((a, b) => Math.max(a, b), least)
  const out: Series[] = [
    { id: 'cpu', name: 'Procesor', short: 'Procesor', values: of((s) => mean(s.cpu)), max: 100, write: known(percent) },
    { id: 'memory', name: 'Zajęta pamięć', short: 'Pamięć', values: of((s) => s.memoryUsed / GB), max: r.memoryTotal / GB, write: known((n) => `${n.toFixed(1).replace('.', ',')}\u00a0GB`) },
    { id: 'disk', name: 'Czas odpowiedzi dysku', short: 'Dysk', values: disk, max: top(disk, 50), write: known((n) => `${formatNumber(Math.round(n))}\u00a0ms`) },
    { id: 'interrupts', name: 'Przerwania sterowników', short: 'Przerwania', values: interrupts, max: top(interrupts, 20), write: known(percent) }
  ]
  // A card that could not be read has no line rather than a flat zero.
  if (r.samples.some((s) => s.gpuBusy !== null)) out.splice(3, 0, { id: 'gpu', name: 'Karta graficzna', short: 'Karta', values: r.samples.map((s) => s.gpuBusy), max: 100, write: known(percent) })
  const frames = longestFrames(r.samples, gameFrames(r)?.stills ?? [])
  if (frames.some((v) => v !== null)) {
    const longest = Math.max(...frames.map((v) => v ?? 0))
    out.unshift({
      id: 'frames', name: 'Najdłuższa klatka gry', short: 'Klatka', values: frames, max: Math.min(FRAME_SCALE.most, Math.max(FRAME_SCALE.least, longest)), ...(longest > FRAME_SCALE.most && { cut: true as const }),
      write: (n) => (n === null ? 'brak' : `${formatNumber(Math.round(n))}\u00a0ms`)
    })
  }
  return out
}

/**
 * Which of the last `readings` up to `index` stands for them all: a second of a game is told by its longest frame, or a stutter
 * would fall between two rows. Any other measure is read as it is.
 */
export function standing(p: Series, index: number, readings: number): number {
  if (p.id !== 'frames') return index
  let best = index
  for (let i = index - 1; i > index - readings && i >= 0; i--) if ((p.values[i] ?? -1) > (p.values[best] ?? -1)) best = i
  return best
}
export const readingAt = (p: Series, index: number, readings: number): number | null => p.values[standing(p, index, readings)] ?? null

/** How many readings make a second. */
export function readingsInSecond(samples: readonly { t: number }[]): number {
  const span = Math.max(1, (samples.at(-1)?.t ?? 0) - (samples[0]?.t ?? 0))
  return Math.max(1, Math.round((1000 * (samples.length - 1)) / span))
}

/** The line as an SVG path, broken where nothing was read; a reading alone between two holes is a dot. */
export function linePath(values: readonly (number | null)[], x: (index: number) => number, y: (value: number) => number): string {
  const known = (i: number): boolean => (values[i] ?? null) !== null
  return values.map((v, i) => (v === null ? '' : `${known(i - 1) ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}${known(i - 1) || known(i + 1) ? '' : 'h0'}`)).join('')
}

/** The sample nearest to `t` (ms since the start); the samples come in order. */
export function sampleAt(samples: readonly { t: number }[], t: number): number {
  let lo = 0
  let hi = samples.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (samples[mid]!.t < t) lo = mid + 1
    else hi = mid
  }
  return lo > 0 && t - samples[lo - 1]!.t <= samples[lo]!.t - t ? lo - 1 : lo
}
