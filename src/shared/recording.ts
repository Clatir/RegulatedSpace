/**
 * Who slowed the computer down (D21): a pure reading of the last two minutes (docs/kontrakty.md 5). A moment is where
 * something was at its limit; the culprit is the process that took much more of that thing than it usually did.
 */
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
    .map(({ from, to }) => {
      const inside = samples.slice(from, to + 1)
      const outside = [...samples.slice(0, from), ...samples.slice(to + 1)]
      const share = (c: Cause): number => mean(over.slice(from, to + 1).map((p) => (p[c] >= 1 ? p[c] : 0)))
      const present = ORDER.filter((c) => share(c) > 0)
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
    })
}
