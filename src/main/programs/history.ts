/**
 * The program's own history of starts (D27): the traces of Windows end after some time, so every opening of the window
 * writes the newest ones down. Nothing works in the background; how far the history reaches is only as true as the traces
 * between two readings were whole.
 */
import { z } from 'zod'
import type { AwayPlace } from '@shared/bin'
import type { UsageCoverage, UsageTrace } from '@shared/programs'
import { jsonFile } from '../jsonFile'

const LIMIT = 20_000
const Kept = z.strictObject({
  /** From when on every start left a trace here; null = not known yet. */
  since: z.number().nullable(),
  /** The last reading whose traces were whole. */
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
  const kept = jsonFile<Kept>({ file: d.file, schema: Kept, empty: { since: null, readAt: 0, last: {} }, log: d.log })

  return {
    /** Takes the new traces in and gives back what the history knows by itself. */
    async take(traces: readonly UsageTrace[], coverage: readonly UsageCoverage[], now: number): Promise<{ traces: UsageTrace[]; coverage: UsageCoverage }> {
      const whole = coverage.find((c) => c.source === 'prefetch')?.since ?? null
      // A hole between the last reading and the oldest trace: a start could have been missed, so the history begins anew.
      const was = kept.get()
      // A reading that failed says nothing about the time before it: the next one closes the hole or finds it.
      const since = whole === null ? was.since : was.since === null || whole > was.readAt ? whole : Math.min(was.since, whole)
      const readAt = whole === null ? was.readAt : now
      const last = { ...was.last }
      for (const t of traces) {
        if (t.at <= 0 || t.at > now) continue
        const key = t.program.toLowerCase()
        if (!(last[key]! >= t.at)) last[key] = t.at
      }
      const rows = Object.entries(last).sort((a, b) => b[1] - a[1]).slice(0, LIMIT)
      await kept.change(() => ({ since, readAt, last: Object.fromEntries(rows) })).catch((e: unknown) => d.log('warn', 'nie udało się zapisać historii uruchomień', e))
      return { traces: rows.map(([program, at]) => ({ source: 'historia', program, at })), coverage: { source: 'historia', since: whole === null ? null : since } }
    }
  }
}

const Removed = z.array(z.strictObject({ path: z.string(), at: z.number(), disk: z.string().optional() }))
const REMOVED_LIMIT = 200

/** Folders that went with their program or that Windows emptied for good: a scan from before still has them, and its rows say so. */
export function createRemoved(d: HistoryDeps) {
  const kept = jsonFile<z.output<typeof Removed>>({ file: d.file, schema: Removed, empty: [], log: d.log })
  return {
    list: (): AwayPlace[] => kept.get().map(({ path, at, disk }) => ({ path, movedAt: at, gone: true, ...(disk !== undefined && { disk }) })),
    /** `disk`: which one has its letter now (`diskKey`); undefined = nobody could say. */
    add: (path: string, at: number, disk?: string): Promise<unknown> => kept.change((was) => [{ path, at, ...(disk !== undefined && { disk }) }, ...was].slice(0, REMOVED_LIMIT)).catch((e: unknown) => d.log('warn', 'nie udało się zapisać usuniętego folderu', e))
  }
}
