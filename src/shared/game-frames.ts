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
  /** Because something else came to the front. */
  left?: true
}

export interface GameFrames {
  pid: number
  /** In the order of their ends. */
  stills: Still[]
  /** Frames per second in a usual second. */
  rate: number
  /** From how many to how many in most of the seconds, when that is not one pace; null = it is. */
  rates: Span | null
  /** Other programs that were in front for a while. */
  others: number[]
  /** ms at the end of which nobody knows how the picture went; null = that is known up to the end. */
  silentMs: number | null
  /** How long before the end of the recording it left the front; null = it was there. */
  leftMs: number | null
  /** ms in which it was in front and nothing measured, or nothing came though it did. */
  unmeasuredMs: number
  /** The part of it for which nobody gave a reason. */
  blankMs: number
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
/** Before the measuring begins there is nothing to miss. */
const BEGUN_MS = 3000
/** A second of many: as many are slower than the lower of the two as are faster than the higher, and so are most in between. */
const PACES = { edge: 0.2, times: 1.5, seconds: 10 }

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
      else if (seen > 0) out.push({ from: t, to: t + seen, ms: seen, open: true, left: true })
    } else if (shown === -1 && screen) continue
    // The first one after a hole has no time: nobody knows when it began.
    else if (gap <= between + NEAR_MS) out.push({ from: t - Math.min(between, gap), to: t, ms: Math.min(between, gap) })
  }
  return out
}

/**
 * Whole seconds of what was seen, one picture laid after another: when each was handed over says little, because a game may
 * do that in pairs or unevenly while the screen shows them evenly. The middle one of the seconds in which it showed anything
 * new, so neither a loading screen nor a long stop changes what it usually does.
 */
function rateOf(stills: readonly Still[]): Pick<GameFrames, 'rate' | 'rates'> {
  const counts: number[] = []
  let time = 0
  let frames = 0
  for (const s of stills) {
    time += s.ms
    if (s.open) continue
    const second = Math.floor(time / 1000)
    counts[second] = (counts[second] ?? 0) + 1
    frames++
  }
  const ran = counts.slice(0, Math.floor(time / 1000)).filter((n) => n > 0).sort((a, b) => a - b)
  const middle = ran[ran.length >> 1] ?? 0
  // Less than about one a second: most of the seconds left out here are its own pace.
  if (middle < 2) return { rate: (frames * 1000) / Math.max(1, time), rates: null }
  const edge = Math.floor(ran.length * PACES.edge)
  const rates: Span = [ran[edge]!, ran.at(-1 - edge)!]
  return { rate: middle, rates: ran.length >= PACES.seconds && rates[1] > rates[0] * PACES.times ? rates : null }
}

/** Where the game was in front and no picture is known, up to the last one that is. */
function holesIn(stills: readonly Still[], spans: readonly Span[]): Span[] {
  const seen = [...stills].sort((a, b) => a.from - b.from)
  const end = stills.at(-1)?.to ?? 0
  const holes: Span[] = []
  let i = 0
  for (const [from, to] of spans) {
    let at = from
    const until = Math.min(to, end)
    for (; i < seen.length && seen[i]!.from < until; i++) {
      if (seen[i]!.from - at > SILENT_MS) holes.push([at, seen[i]!.from])
      at = Math.max(at, seen[i]!.to)
    }
    if (until - at > SILENT_MS) holes.push([at, until])
  }
  return holes.filter((h) => h[1] > BEGUN_MS)
}

const made = new WeakMap<Recording, GameFrames | null>()

/** The game the recording is about; null = no frames, or too few to say anything. */
export function gameFrames(r: Recording): GameFrames | null {
  if (!made.has(r)) made.set(r, read(r))
  return made.get(r)!
}

function read(r: Recording): GameFrames | null {
  if (!r.frames?.rows.length) return null
  const { front, until = -Infinity, unmeasured = [], lost = [] } = r.frames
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
    // The last time in front ends with the recording; any other, because something else came.
    if (end > last.to + NEAR_MS && !last.open) stills.push({ from: last.to, to: end, ms: end - last.to, open: true, ...(end === to && !(pid === atMark && to === spans.at(-1)![1]) && { left: true as const }) })
  }
  stills.sort((a, b) => a.to - b.to)

  const end = spans.at(-1)?.[1] ?? r.markedAt
  const silent = end - stills.reduce((latest, s) => Math.max(latest, s.to), spans.at(-1)?.[0] ?? 0)
  const inFront = (u: Span): number => (front ? spans.reduce((s, x) => s + shared(u, x), 0) : u[1] - u[0])
  const total = (all: readonly Span[]): number => all.reduce((sum, u) => sum + inFront(u), 0)
  const within = (h: Span, all: readonly Span[]): boolean => all.some((u) => shared(h, u) > 0)
  // What broke has its own time, and the moment until the first frame after it belongs to it.
  const holes = holesIn(stills, spans).filter((h) => !within(h, unmeasured))
  const left = r.markedAt - end
  return {
    pid,
    stills,
    ...rateOf(stills),
    others: all.filter((x) => x !== main).map((x) => x.pid),
    silentMs: silent > SILENT_MS ? silent : null,
    leftMs: left > LEFT_MS ? left : null,
    unmeasuredMs: total(unmeasured) + total(holes),
    blankMs: total(holes.filter((h) => !within(h, lost)))
  }
}
