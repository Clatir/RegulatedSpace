/**
 * Who slowed the computer down (D21): a pure reading of the last two minutes (docs/kontrakty.md 5). A moment is where
 * something was at its limit; the culprit is the process that took much more of that thing than it usually did. A stutter
 * is a frame of the game that took much longer than usual (D55): a symptom, so it is told with what was at its limit then.
 */
import type { Recording, RecordingFrame, RecordingSample } from './slow'

export type Cause = 'procesor' | 'pamiec' | 'dysk' | 'karta' | 'sterowniki' | 'zatrzymanie'

export interface Culprit {
  pid: number
  /** As `ProcessRow.born` and its file; absent = the recording does not say. */
  born?: string
  program?: string
  name: string
  /** In the unit of the cause: % of the processor or the card, B/s, pages/s. */
  value: number
  usual: number
}

export interface Moment {
  /** ms since the start of the recording */
  from: number
  to: number
  cause: Cause
  /** The worst reading of what was at its limit and the usual one in this recording. */
  value: number
  usual: number
  /** The disk or the graphics card. */
  device: string | null
  culprits: Culprit[]
  /** Everything else that was at its limit in the same moment. */
  also: Cause[]
}

/** From these readings on, a thing is at its limit. */
export const LIMITS = {
  cpu: 95,
  interrupts: 15,
  memoryShare: 0.92,
  hardFaults: 500,
  diskBusy: 90,
  diskQueue: 4,
  diskMs: 50,
  gpu: 97,
  late: 200
}
/** Moments closer than this are one. */
const JOIN_MS = 750
/** The user presses the shortcut just after it happened. */
const NEAR_MARK_MS = 15_000
const MAX_MOMENTS = 3
const MAX_CULPRITS = 3

const COL = { cpu: 1, memory: 2, read: 3, write: 4, faults: 5, gpu: 6 } as const
type Top = RecordingSample['top'][number]

const median = (values: number[]): number => {
  if (values.length === 0) return 0
  const s = [...values].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}
const mean = (values: number[]): number => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0)

/** How far over its limit each thing is in one sample; below 1 it does not count. */
function pressure(s: RecordingSample, r: Recording): Record<Cause, number> {
  const disk = Math.max(0, ...s.disks.map((d) => Math.min(d.busy / LIMITS.diskBusy, Math.max(d.queue / LIMITS.diskQueue, d.msPerIo / LIMITS.diskMs))))
  return {
    procesor: mean(s.cpu) / LIMITS.cpu,
    pamiec: Math.min(s.memoryUsed / r.memoryTotal / LIMITS.memoryShare, s.hardFaults / LIMITS.hardFaults),
    dysk: disk,
    karta: s.gpuBusy === null ? 0 : s.gpuBusy / LIMITS.gpu,
    sterowniki: s.interrupts / LIMITS.interrupts,
    zatrzymanie: s.late / LIMITS.late
  }
}

/** Drivers and memory explain a busy processor or disk, not the other way round. */
const ORDER: Cause[] = ['sterowniki', 'pamiec', 'dysk', 'procesor', 'karta', 'zatrzymanie']

const usageOf: Record<Cause, ((t: Top) => number) | null> = {
  procesor: (t) => t[COL.cpu],
  pamiec: (t) => t[COL.faults],
  dysk: (t) => t[COL.read] + t[COL.write],
  karta: (t) => Math.max(0, t[COL.gpu]),
  sterowniki: null,
  // The computer stood still and nothing was seen at its limit: whoever took the processor around it.
  zatrzymanie: (t) => t[COL.cpu]
}

const reading: Record<Cause, (s: RecordingSample) => number> = {
  procesor: (s) => mean(s.cpu),
  pamiec: (s) => s.hardFaults,
  dysk: (s) => Math.max(0, ...s.disks.map((d) => d.msPerIo)),
  karta: (s) => s.gpuBusy ?? 0,
  sterowniki: (s) => s.interrupts,
  zatrzymanie: (s) => s.late
}

function culprits(cause: Cause, inside: RecordingSample[], outside: RecordingSample[], r: Recording): Culprit[] {
  const use = usageOf[cause]
  if (!use) return []
  const average = (samples: RecordingSample[]): Map<number, number> => {
    const sum = new Map<number, number>()
    for (const s of samples) for (const t of s.top) sum.set(t[0], (sum.get(t[0]) ?? 0) + use(t))
    for (const [pid, v] of sum) sum.set(pid, v / samples.length)
    return sum
  }
  const now = average(inside)
  const before = outside.length ? average(outside) : new Map<number, number>()
  const rows = [...now].map(([pid, value]) => ({ pid, name: r.processes[pid] ?? `proces ${pid}`, ...r.origins?.[pid], value, usual: before.get(pid) ?? 0 }))
  const total = rows.reduce((sum, x) => sum + Math.max(0, x.value - x.usual), 0)
  return rows
    .filter((x) => x.value - x.usual > 0 && x.value - x.usual >= total * 0.1)
    .sort((a, b) => b.value - b.usual - (a.value - a.usual))
    .slice(0, MAX_CULPRITS)
}

export function findMoments(r: Recording): Moment[] {
  const { samples } = r
  if (samples.length === 0) return []
  const over = samples.map((s) => pressure(s, r))
  const spans: { from: number; to: number; weight: number }[] = []
  samples.forEach((s, i) => {
    const worst = Math.max(...Object.values(over[i]!))
    if (worst < 1) return
    const start = i > 0 ? samples[i - 1]!.t : s.t
    const last = spans.at(-1)
    const weight = worst * (s.t <= r.markedAt && r.markedAt - s.t <= NEAR_MARK_MS ? 3 : 1)
    if (last && start - samples[last.to]!.t <= JOIN_MS) {
      last.to = i
      last.weight += weight
    } else spans.push({ from: i, to: i, weight })
  })
  return spans
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_MOMENTS)
    .map(({ from, to }) => momentOf(r, over, from, to)!)
}

/** What was at its limit from one sample to another and who took it; null = nothing but what does not count (`except`). */
function momentOf(r: Recording, over: readonly Record<Cause, number>[], from: number, to: number, except: readonly Cause[] = []): Moment | null {
  const { samples } = r
  const inside = samples.slice(from, to + 1)
  const outside = [...samples.slice(0, from), ...samples.slice(to + 1)]
  const share = (c: Cause): number => mean(over.slice(from, to + 1).map((p) => (p[c] >= 1 ? p[c] : 0)))
  const present = ORDER.filter((c) => share(c) > 0 && !except.includes(c))
  if (!present.length) return null
  // What held for at least half as long as the strongest one, and of these the one nearest to the root.
  const top = Math.max(...present.map(share))
  const cause = present.find((c) => share(c) >= top / 2)!
  const worst = inside.reduce((a, b) => (reading[cause](b) > reading[cause](a) ? b : a))
  const device = cause === 'karta' ? r.gpu : cause === 'dysk' ? (worst.disks.reduce((a, b) => (b.msPerIo * b.busy > a.msPerIo * a.busy ? b : a)).name ?? null) : null
  return {
    from: from > 0 ? samples[from - 1]!.t : samples[from]!.t,
    to: samples[to]!.t,
    cause,
    value: reading[cause](worst),
    usual: median(outside.map(reading[cause])),
    device,
    culprits: culprits(cause, inside, outside, r),
    also: present.filter((c) => c !== cause)
  }
}

// ------------------------------------------------------------------ frames of the game (D55)

export interface Stutter {
  /** ms since the start of the recording; the stutter is the time without a new frame, or several such times close together. */
  from: number
  to: number
  /** The longest time without a new frame, and how long a frame usually took around it. */
  ms: number
  usual: number
  /** How many frames in it took too long. */
  frames: number
  /** So long that it may just as well be a loading screen. */
  long: boolean
  /** What was at its limit just then; null = nothing that was not at its limit all the time (`always`). */
  moment: Moment | null
  always: Cause[]
  /** false = the graphics card could not be read then, so nobody knows whether it was at its limit. */
  cardRead: boolean
}

export interface FrameReport {
  /** The program that was in front the longest. */
  pid: number
  name: string
  /** Frames per second: the median. */
  rate: number
  /** ms; one frame in a hundred took longer. */
  slowest: number
  /** The worst of them, those just before the shortcut first; `count` = all. */
  stutters: Stutter[]
  count: number
  /** ms from its last frame to the end of the recording, when that is long: it stopped showing them or left the front. */
  silentMs: number | null
  /** Other programs that were in front for a while. */
  others: string[]
}

/**
 * A stutter is a frame that took at least so many times longer than usual and at least so long. „Usual” is what a third of
 * the time around it went by in frames as short or shorter: the middle would call a game that stutters all the time normal,
 * and a program that draws only when something changes would seem to stutter whenever nothing did.
 */
export const STUTTER = { times: 2.5, ms: 40, longMs: 2000 }
const USUAL = { share: 1 / 3, aroundMs: 15_000, stepMs: 2000, mostMs: 5000 }
/** Fewer frames, or a shorter time, say nothing about what is usual. */
const FEWEST = { frames: 30, ms: 2000 }
/** Frames come to the agent a moment late. */
const SILENT_MS = 2000

interface Timed {
  t: number
  /** ms in which the program showed nothing new. */
  ms: number
}

/** The frames of each program with their times; the first after a hole has none, because nobody knows when it began. */
function timed(rows: readonly RecordingFrame[]): Map<number, Timed[]> {
  const out = new Map<number, Timed[]>()
  const last = new Map<number, number>()
  for (const [t, pid, between] of [...rows].sort((a, b) => a[0] - b[0])) {
    const gap = t - (last.get(pid) ?? -Infinity)
    last.set(pid, t)
    // A program may draw in two places at once: what counts is that nothing new came from either.
    if (gap > between + 2) continue
    if (!out.has(pid)) out.set(pid, [])
    out.get(pid)!.push({ t, ms: Math.min(between, gap) })
  }
  return out
}

/** How long a frame usually took around `t`. */
function usualAround(frames: readonly Timed[]): (t: number) => number {
  const known = new Map<number, number>()
  return (t) => {
    const step = Math.floor(t / USUAL.stepMs)
    if (!known.has(step)) {
      const middle = (step + 0.5) * USUAL.stepMs
      const near = frames.filter((f) => Math.abs(f.t - middle) <= USUAL.aroundMs).sort((a, b) => a.ms - b.ms)
      // One loading screen is not what the whole time around it was like.
      const weight = (f: Timed): number => Math.min(f.ms, USUAL.mostMs)
      let left = near.reduce((sum, f) => sum + weight(f), 0) * USUAL.share
      known.set(step, near.find((f) => (left -= weight(f)) <= 0)?.ms ?? 0)
    }
    return known.get(step)!
  }
}

/** How the game in front ran; null = no frames, or too few to say anything. */
export function findStutters(r: Recording): FrameReport | null {
  const { samples } = r
  const all = timed(r.frames?.rows ?? [])
  const time = (f: readonly Timed[]): number => f.reduce((sum, x) => sum + x.ms, 0)
  const [main, ...rest] = [...all].filter(([, f]) => f.length >= FEWEST.frames && time(f) >= FEWEST.ms).sort((a, b) => time(b[1]) - time(a[1]))
  if (!main || !samples.length) return null
  const [pid, frames] = main
  const name = (p: number): string => r.processes[p] ?? `proces ${p}`

  const usual = usualAround(frames)
  const spans: (Pick<Stutter, 'from' | 'to' | 'ms' | 'usual' | 'frames'>)[] = []
  for (const { t, ms } of frames) {
    // Looking around is the slow part, and few frames get this far.
    if (ms < STUTTER.ms) continue
    const normal = usual(t)
    if (ms < normal * STUTTER.times) continue
    const last = spans.at(-1)
    if (last && t - ms - last.to <= JOIN_MS) {
      last.to = t
      last.frames++
      if (ms > last.ms) Object.assign(last, { ms, usual: normal })
    } else spans.push({ from: t - ms, to: t, ms, usual: normal, frames: 1 })
  }

  const over = samples.map((s) => pressure(s, r))
  const weight = (s: { to: number; ms: number }): number => s.ms * (s.to <= r.markedAt && r.markedAt - s.to <= NEAR_MARK_MS ? 3 : 1)
  const told = spans.sort((a, b) => weight(b) - weight(a)).slice(0, MAX_MOMENTS)
  const ms = frames.map((f) => f.ms).sort((a, b) => a - b)
  const silent = samples.at(-1)!.t - frames.at(-1)!.t
  return {
    pid,
    name: name(pid),
    rate: 1000 / median(ms),
    slowest: ms[Math.floor(ms.length * 0.99)]!,
    stutters: told.map((s) => ({ ...s, long: s.ms >= STUTTER.longMs, ...limitsAt(r, over, s.from, s.to) })),
    count: spans.length,
    silentMs: silent > SILENT_MS ? silent : null,
    others: [...new Set(rest.map(([p]) => name(p)))].filter((n) => n !== name(pid))
  }
}

/** A reading tells of the time since the one before it, so those that touch the stutter are asked. */
function limitsAt(r: Recording, over: readonly Record<Cause, number>[], from: number, to: number): Pick<Stutter, 'moment' | 'always' | 'cardRead'> {
  const { samples } = r
  const touched = samples.flatMap((s, i) => (s.t > from && (i === 0 || samples[i - 1]!.t < to) ? [i] : []))
  if (!touched.length) return { moment: null, always: [], cardRead: false }
  const [first, last] = [touched[0]!, touched.at(-1)!]
  const outside = over.filter((_, i) => i < first || i > last)
  const always = ORDER.filter((c) => over.slice(first, last + 1).some((p) => p[c] >= 1) && outside.filter((p) => p[c] >= 1).length > outside.length / 2)
  return { moment: momentOf(r, over, first, last, always), always, cardRead: samples.slice(first, last + 1).every((s) => s.gpuBusy !== null) }
}
