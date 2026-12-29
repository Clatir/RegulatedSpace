/**
 * The frames in a recording as a line of time (D55): from when to when each picture of the game stood still. The words, the
 * chart and the numbers are all made of this one, so a stutter in one is a stutter in the others. Pure.
 */
import type { Recording, RecordingFrame } from './slow'

/** A picture that stood still: ms without a new one. */
export interface Still {
  /** ms since the start of the recording */
  from: number
  to: number
  ms: number
  /** Nobody saw its end: it stood at least so long. */
  open?: true
}

export interface GameFrames {
  pid: number
  /** In the order of their ends. */
  stills: Still[]
  /** Frames per second in a usual second. */
  rate: number
  /** Other programs that were in front for a while. */
  others: number[]
  /** ms at the end of which nobody knows how the picture went; null = that is known up to the end. */
  silentMs: number | null
  /** How long before the end of the recording it left the front; null = it was there. */
  leftMs: number | null
  /** ms in which it was in front and nothing measured. */
  unmeasuredMs: number
}

/** Fewer frames, or a shorter time, say nothing about what is usual. */
const FEWEST = { frames: 30, ms: 2000 }
/** Two places in which a program draws at the same time for longer than this are not one after the other. */
const TOGETHER_MS = 1000
/** Rounding, and the clocks of two programs. */
const NEAR_MS = 2
/** From here on, a silence at the end is told. */
export const SILENT_MS = 500
const LEFT_MS = 1000

type Span = readonly [from: number, to: number]
const shared = (a: Span, b: Span): number => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]))
const timeOf = (stills: readonly Still[]): number => stills.reduce((sum, s) => sum + s.ms, 0)

function grouped<K>(rows: readonly RecordingFrame[], key: (row: RecordingFrame) => K): Map<K, RecordingFrame[]> {
  const out = new Map<K, RecordingFrame[]>()
  for (const row of rows) {
    const k = key(row)
    const list = out.get(k)
    if (list) list.push(row)
    else out.set(k, [row])
  }
  return out
}

/**
 * A program may draw in more than one place: the game in one, a launcher or a video in another. The busiest is the game, and
 * the ones before and after it are the same game with another resolution; what draws beside it is left out.
 */
function mainPlaces(rows: readonly RecordingFrame[]): RecordingFrame[][] {
  const taken: RecordingFrame[][] = []
  const span = (p: readonly RecordingFrame[]): Span => [p[0]![0], p.at(-1)![0]]
  for (const place of [...grouped(rows, (r) => r[4] ?? 0).values()].sort((a, b) => b.length - a.length)) if (taken.every((t) => shared(span(t), span(place)) <= TOGETHER_MS)) taken.push(place)
  return taken
}

/**
 * Each picture of one place. Where Windows says how long it was on the screen, that is what a person saw, but only while the
 * game was in front (`spans`): the last picture before it was minimized stood for nobody.
 */
function stillsOf(place: readonly RecordingFrame[], spans: readonly Span[]): Still[] {
  const out: Still[] = []
  const screen = place.some((r) => r[3] >= 0)
  let last = -Infinity
  let i = 0
  for (const [t, , between, shown] of place) {
    const gap = t - last
    last = t
    if (shown >= 0) {
      while (i + 1 < spans.length && spans[i + 1]![0] <= t) i++
      const seen = spans.length ? spans[i]![1] - t : Infinity
      if (shown <= seen) out.push({ from: t, to: t + shown, ms: shown })
      else if (seen > 0) out.push({ from: t, to: t + seen, ms: seen, open: true })
    } else if (shown === -1 && screen) continue
    // The first one after a hole has no time: nobody knows when it began.
    else if (gap <= between + NEAR_MS) out.push({ from: t - Math.min(between, gap), to: t, ms: Math.min(between, gap) })
  }
  return out
}

/** Whole seconds, the middle one of them: a loading screen or a stutter does not change what the game usually does. */
function rateOf(stills: readonly Still[]): number {
  const counts: number[] = []
  let start = -Infinity
  let end = -Infinity
  let now: number[] = []
  const close = (): void => {
    const whole = Math.floor((end - start) / 1000)
    for (let i = 0; i < whole; i++) counts.push(now[i] ?? 0)
  }
  for (const s of stills) {
    if (s.from > end + NEAR_MS) {
      if (now.length) close()
      start = s.from
      now = []
    }
    end = Math.max(end, s.to)
    if (s.open) continue
    const second = Math.floor((s.to - start) / 1000)
    now[second] = (now[second] ?? 0) + 1
  }
  if (now.length) close()
  counts.sort((a, b) => a - b)
  return counts[counts.length >> 1] || (stills.length * 1000) / Math.max(1, timeOf(stills))
}

const made = new WeakMap<Recording, GameFrames | null>()

/** The game the recording is about; null = no frames, or too few to say anything. */
export function gameFrames(r: Recording): GameFrames | null {
  if (!made.has(r)) made.set(r, read(r))
  return made.get(r)!
}

function read(r: Recording): GameFrames | null {
  if (!r.frames?.rows.length) return null
  const { front, until = -Infinity, unmeasured = [] } = r.frames
  const spansOf = (pid: number): Span[] => (front ?? []).filter((f) => f[2] === pid).map(([from, to]) => [from, to])
  const atMark = front?.at(-1)?.[2]
  /** For it the end of the recording is no end. */
  const seenBy = (pid: number): Span[] => spansOf(pid).map((s, i, spans) => (pid === atMark && i === spans.length - 1 ? [s[0], Infinity] : s))
  const all = [...grouped([...r.frames.rows].sort((a, b) => a[0] - b[0]), (row) => row[1])]
    .map(([pid, rows]) => ({ pid, stills: mainPlaces(rows).flatMap((place) => stillsOf(place, seenBy(pid))).sort((a, b) => a.to - b.to) }))
    .filter(({ stills }) => stills.length >= FEWEST.frames && timeOf(stills) >= FEWEST.ms)
    .sort((a, b) => timeOf(b.stills) - timeOf(a.stills))
  // The shortcut is pressed for the program in front of the person.
  const main = all.find(({ pid }) => atMark === pid) ?? all[0]
  if (!main) return null

  const { pid } = main
  const spans = spansOf(pid)
  const stills = [...main.stills]
  for (const [from, to] of spans) {
    // The picture stood until it left, or until the shortcut, and its frame never came.
    const last = main.stills.findLast((s) => s.from >= from && s.from <= to)
    if (!last) continue
    const hole = unmeasured.find((u) => u[1] > last.to)
    const end = Math.min(to, until, hole?.[0] ?? Infinity)
    if (end > last.to + NEAR_MS && !last.open) stills.push({ from: last.to, to: end, ms: end - last.to, open: true })
  }
  stills.sort((a, b) => a.to - b.to)

  const end = spans.at(-1)?.[1] ?? r.markedAt
  const silent = end - stills.reduce((latest, s) => Math.max(latest, s.to), 0)
  const left = r.markedAt - end
  return {
    pid,
    stills,
    rate: rateOf(stills),
    others: all.filter((x) => x !== main).map((x) => x.pid),
    silentMs: silent > SILENT_MS ? silent : null,
    leftMs: left > LEFT_MS ? left : null,
    unmeasuredMs: unmeasured.reduce((sum, u) => sum + (front ? spans.reduce((s, x) => s + shared(u, x), 0) : u[1] - u[0]), 0)
  }
}
