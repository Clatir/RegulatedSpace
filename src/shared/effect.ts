/**
 * Did a change help (D17)? Only a measurement before and after may say so. Starts of Windows are compared with starts of
 * the same kind, because a fast start and a full one measure different things.
 */
import type { BootRow } from './slow'

/** Fewer than this on either side is one lucky or unlucky start, not a measurement. */
export const MIN_BOOTS = 2
/** No more than this, the nearest to the change: older starts tell about an older computer. */
export const MAX_BOOTS = 5
/** Both must be passed before the difference is more than the usual spread of starts. */
export const MIN_MS = 1000
export const MIN_SHARE = 0.05

export interface BootEffect {
  /** The kind of start compared; null when none was measured on both sides. */
  kind: 'pelny' | 'szybki' | null
  before: { ms: number; count: number } | null
  after: { ms: number; count: number } | null
  verdict: 'lepiej' | 'gorzej' | 'bez-zmian' | 'za-malo'
  /** Other changes made between the same two starts: the result belongs to all of them. */
  together: string[]
}

const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

export function bootEffect(changeId: string, changes: readonly { id: string; at: number; atRestart?: true }[], boots: readonly BootRow[]): BootEffect {
  const change = changes.find((c) => c.id === changeId)
  const at = change?.at
  const nothing: BootEffect = { kind: null, before: null, after: null, verdict: 'za-malo', together: [] }
  if (at === undefined) return nothing
  const starts = [...boots].sort((a, b) => a.at - b.at)
  const previous = starts.filter((b) => b.at <= at).at(-1)?.at ?? -Infinity
  const next = starts.find((b) => b.at > at)?.at ?? Infinity
  const together = changes.filter((c) => c.id !== changeId && c.at > previous && c.at < next).map((c) => c.id)
  // Another change made later starts a new comparison: starts after it say nothing about this one.
  const end = Math.min(...changes.filter((c) => c.at >= next).map((c) => c.at), Infinity)
  // The same the other way round: what was measured before an earlier change was another computer.
  const begin = Math.max(...changes.filter((c) => c.at <= previous).map((c) => c.at), -Infinity)
  const from = change?.atRestart ? (starts.find((b) => b.at > at && b.kind === 'pelny')?.at ?? Infinity) : at

  let best: BootEffect = { ...nothing, together }
  for (const kind of ['pelny', 'szybki'] as const) {
    const measured = starts.filter((b) => b.kind === kind && b.ms !== null)
    const before = measured.filter((b) => b.at <= at && b.at > begin).slice(-MAX_BOOTS).map((b) => b.ms!)
    const after = measured.filter((b) => b.at > at && b.at >= from && b.at < end).slice(0, MAX_BOOTS).map((b) => b.ms!)
    const enough = Math.min(before.length, after.length)
    if (best.kind !== null && enough <= Math.min(best.before?.count ?? 0, best.after?.count ?? 0)) continue
    if (before.length + after.length === 0) continue
    const side = (v: number[]) => (v.length ? { ms: median(v), count: v.length } : null)
    const b = side(before)
    const a = side(after)
    let verdict: BootEffect['verdict'] = 'za-malo'
    if (b && a && enough >= MIN_BOOTS) {
      const less = b.ms - a.ms
      const clear = Math.abs(less) >= MIN_MS && Math.abs(less) >= b.ms * MIN_SHARE
      // Every start after has to be on the same side of the typical start before, otherwise it is only spread.
      const steady = less > 0 ? Math.max(...after) < b.ms : Math.min(...after) > b.ms
      verdict = clear && steady ? (less > 0 ? 'lepiej' : 'gorzej') : 'bez-zmian'
    }
    best = { kind, before: b, after: a, verdict, together }
  }
  return best
}
