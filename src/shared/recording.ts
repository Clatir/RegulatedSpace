/**
 * Who slowed the computer down (D21): a pure reading of the last two minutes (docs/kontrakty.md 5). A moment is where
 * something was at its limit; the culprit is the process that took much more of that thing than it usually did. A stutter
 * is a frame of the game that took much longer than usual (D55): a symptom, so it is told with what was at its limit then.
 */
import { SILENT_MS, gameFrames, type Still } from './game-frames'
import type { Recording, RecordingSample } from './slow'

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
  /** Nobody saw the end of the longest one, so it lasted at least so long. */
  open: boolean
  /** Because something else came to the front; false = nobody knows how it went on, or it went on at the shortcut. */
  left: boolean
  /** So long that it may just as well be a loading screen. */
  long: boolean
  /** Windows lost what it knew about frames just then, so it may be only the trace of that. */
  lost: boolean
  /** What was at its limit just then; null = nothing that was not at its limit all the time (`always`). */
  moment: Moment | null
  always: Cause[]
  /** false = the graphics card could not be read then, so nobody knows whether it was at its limit. */
  cardRead: boolean
}

export interface FrameReport {
  /** The program in front at the shortcut; when it has no frames, the one that was there the longest. */
  pid: number
  name: string
  /** Frames per second in a usual second; those that reached the screen, where Windows says so. */
  rate: number
  /** From how many to how many in most of the seconds, when that is not one pace; null = it is. */
  rates: readonly [low: number, high: number] | null
  /** ms; one frame in a hundred took longer. */
  slowest: number
  /** The worst of them, those just before the shortcut first; `count` = all. */
  stutters: Stutter[]
  count: number
  /** ms at the end of which nobody knows how the picture went, so nobody may say that it did not stutter; null = known. */
  silentMs: number | null
  /** How long before the end of the recording the game left the front; null = it was there. */
  leftMs: number | null
  /** ms in which it was in front and nothing measured, or nothing came though it did. */
  unmeasuredMs: number
  /** The part of it for which nobody gave a reason. */
  blankMs: number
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

interface Usual {
  /** What a frame is measured against. */
  bar: number
  /** How often a new one came: frames made in pairs are not all as long as the longer of the two. */
  every: number
}

/** How long a frame usually took around `t`. */
function usualAround(stills: readonly Still[]): (t: number) => Usual {
  const known = new Map<number, Usual>()
  return (t) => {
    const step = Math.floor(t / USUAL.stepMs)
    if (!known.has(step)) {
      const middle = (step + 0.5) * USUAL.stepMs
      const near = stills.filter((s) => Math.abs(s.from - middle) <= USUAL.aroundMs).sort((a, b) => a.ms - b.ms)
      // One loading screen is not what the whole time around it was like.
      const weight = (s: Still): number => Math.min(s.ms, USUAL.mostMs)
      let left = near.reduce((sum, s) => sum + weight(s), 0) * USUAL.share
      const bar = near.find((s) => (left -= weight(s)) <= 0)?.ms ?? 0
      known.set(step, { bar, every: mean(near.filter((s) => s.ms <= bar * STUTTER.times).map((s) => s.ms)) })
    }
    return known.get(step)!
  }
}

/** How the game in front ran; null = no frames, or too few to say anything. */
export function findStutters(r: Recording): FrameReport | null {
  const { samples } = r
  const game = gameFrames(r)
  if (!game || !samples.length) return null
  const { pid, stills, rate, rates, silentMs, leftMs, unmeasuredMs, blankMs } = game
  const name = (p: number): string => r.processes[p] ?? `proces ${p}`

  const usual = usualAround(stills)
  const spans: Pick<Stutter, 'from' | 'to' | 'ms' | 'usual' | 'frames' | 'open' | 'left'>[] = []
  for (const { from, to, ms, open = false, left = false } of stills) {
    // Looking around is the slow part, and few frames get this far.
    if (ms < STUTTER.ms) continue
    const { bar, every } = usual(from)
    if (ms < bar * STUTTER.times) continue
    const last = spans.at(-1)
    if (last && from - last.to <= JOIN_MS) {
      last.to = to
      last.frames++
      if (ms > last.ms) Object.assign(last, { ms, usual: every, open, left })
    } else spans.push({ from, to, ms, usual: every, frames: 1, open, left })
  }

  const over = samples.map((s) => pressure(s, r))
  const weight = (s: { to: number; ms: number }): number => s.ms * (r.markedAt - s.to <= NEAR_MARK_MS ? 3 : 1)
  const told = spans.sort((a, b) => weight(b) - weight(a)).slice(0, MAX_MOMENTS)
  const ms = stills.map((s) => s.ms).sort((a, b) => a - b)
  return {
    pid,
    name: name(pid),
    rate,
    rates,
    slowest: ms[Math.floor(ms.length * 0.99)]!,
    stutters: told.map((s) => ({ ...s, long: s.ms >= STUTTER.longMs, lost: (r.frames?.lost ?? []).some(([from, to]) => from < s.to && to > s.from), ...limitsAt(r, over, s.from, s.to) })),
    count: spans.length,
    silentMs,
    leftMs,
    unmeasuredMs,
    blankMs,
    others: [...new Set(game.others.map(name))].filter((n) => n !== name(pid))
  }
}

/** Only then may „none” be said: an end nobody saw is where a picture may have stood, and it is why the shortcut was pressed. */
export const sawAll = (f: FrameReport): boolean => f.silentMs === null && f.unmeasuredMs <= SILENT_MS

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
