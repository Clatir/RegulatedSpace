/**
 * The program's own history of starts (D27): the traces of Windows end after some time, so every opening of the window
 * writes the newest ones down. Nothing works in the background; how far the history reaches is only as true as the traces
 * between two readings were whole.
 */
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import type { UsageCoverage, UsageTrace } from '@shared/programs'
import { writeFileAtomic } from '../atomic'

const LIMIT = 20_000
const Kept = z.strictObject({
  /** From when on every start left a trace here; null = not known yet. */
  since: z.number().nullable(),
  readAt: z.number(),
  /** Program, in lower case → its last start. */
  last: z.record(z.string(), z.number())
})
type Kept = z.output<typeof Kept>

export interface HistoryDeps {
  file: string
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

export function createHistory(d: HistoryDeps) {
  let kept: Kept = { since: null, readAt: 0, last: {} }
  /** A file that cannot be read now is not written over. */
  let locked = false
  try {
    const r = Kept.safeParse(JSON.parse(readFileSync(d.file, 'utf8')))
    if (r.success) kept = r.data
    else d.log('warn', 'historia uruchomień jest nieczytelna, zaczynam nową')
  } catch (e) {
    if (e instanceof SyntaxError) d.log('warn', 'historia uruchomień jest nieczytelna, zaczynam nową')
    else if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
      locked = true
      d.log('warn', 'nie można teraz odczytać historii uruchomień', e)
    }
  }

  return {
    /** Takes the new traces in and gives back what the history knows by itself. */
    async take(traces: readonly UsageTrace[], coverage: readonly UsageCoverage[], now: number): Promise<{ traces: UsageTrace[]; coverage: UsageCoverage }> {
      const whole = coverage.find((c) => c.source === 'prefetch')?.since ?? null
      // A hole between the last reading and the oldest trace: a start could have been missed, so the history begins anew.
      const since = whole === null ? null : kept.since === null || whole > kept.readAt ? whole : Math.min(kept.since, whole)
      const last = { ...kept.last }
      for (const t of traces) {
        if (t.at <= 0 || t.at > now) continue
        const key = t.program.toLowerCase()
        if (!(last[key]! >= t.at)) last[key] = t.at
      }
      const rows = Object.entries(last).sort((a, b) => b[1] - a[1]).slice(0, LIMIT)
      kept = { since, readAt: now, last: Object.fromEntries(rows) }
      if (!locked) await writeFileAtomic(d.file, JSON.stringify(kept)).catch((e: unknown) => d.log('warn', 'nie udało się zapisać historii uruchomień', e))
      return { traces: rows.map(([program, at]) => ({ source: 'historia', program, at })), coverage: { source: 'historia', since } }
    }
  }
}
