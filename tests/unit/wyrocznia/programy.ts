/**
 * „Nieużywany” as docs/kontrakty.md 7, D26, D27, D31 and spec 8 describe it: a date from a trace, installed longer ago than the
 * threshold, and traces that reach back over the whole of it; otherwise „nie wiadomo”. Where they are silent: a date of 0 or
 * one from the future is no date; the library of games speaks only for games.
 */
import type { ProgramEntry, ProgramRow, UsageCoverage, UsageTrace } from '@shared/programs'

const low = (p: string): string => p.toLowerCase().replace(/\\+$/, '')
const fileName = (p: string): string => low(p).split('\\').at(-1)!

/** The traces that speak of this program and of no other. */
export function tracesFor(p: ProgramEntry, all: readonly ProgramEntry[], traces: readonly UsageTrace[]): UsageTrace[] {
  return traces.filter((t) => {
    if (t.program.includes('\\')) return (p.folder !== null && low(t.program).startsWith(`${low(p.folder)}\\`)) || p.executables.some((e) => low(e) === low(t.program))
    const owners = all.filter((x) => x.executables.some((e) => fileName(e) === low(t.program)))
    return owners.length === 1 && owners[0]!.id === p.id
  })
}

export interface Answer {
  at: number | null
  state: 'uzywany' | 'nieuzywany' | 'nie-wiadomo'
}

export function answerFor(p: ProgramEntry, all: readonly ProgramEntry[], o: { traces: readonly UsageTrace[]; coverage: readonly UsageCoverage[]; now: number; thresholdMs: number }): Answer {
  const dates = tracesFor(p, all, o.traces)
    .map((t) => t.at)
    .filter((at) => at > 0 && at <= o.now)
  const at = dates.length ? Math.max(...dates) : null
  const limit = o.now - o.thresholdMs
  if (at === null) return { at, state: 'nie-wiadomo' }
  if (at >= limit) return { at, state: 'uzywany' }
  const oldEnough = p.installedAt !== null && p.installedAt < limit
  const game = p.source !== 'windows' && p.source !== 'store'
  const reached = o.coverage.some((c) => c.since !== null && c.since <= limit && (c.source !== 'launcher' || game))
  return { at, state: oldEnough && reached && p.essential === null ? 'nieuzywany' : 'nie-wiadomo' }
}

/** Two programs in one folder, or one inside the other, take that space once. */
export function unusedSum(rows: readonly ProgramRow[]): { count: number; bytes: number | null; unknown: number } {
  const unused = rows.filter((r) => r.state === 'nieuzywany')
  const known = unused.filter((r) => r.bytes !== null && r.folder !== null)
  const places = new Map(known.map((r) => [low(r.folder!), r.bytes!]))
  let bytes = 0
  for (const [at, b] of places) if (![...places.keys()].some((other) => at.startsWith(`${other}\\`))) bytes += b
  return { count: unused.length, bytes: known.length ? bytes : null, unknown: unused.length - known.length }
}
