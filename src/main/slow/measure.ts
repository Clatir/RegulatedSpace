/**
 * The quiet moment before and after a change (D17). A change of what starts with Windows works from the next start, so
 * „before” can be measured right after the click, and „after” once Windows has started again.
 */
import { z } from 'zod'
import type { Outcome } from '@shared/api'
import type { ProcessSample, RestSample } from '@shared/slow'
import { jsonFile } from '../jsonFile'

export const SAMPLE_MS = 5000
/** Windows itself is busy for a while after a start; what is measured then is the start, not the rest. */
export const SETTLED_MS = 10 * 60_000
const AGAIN_MS = 10 * 60_000
/** One program with so much of the processor: somebody is working, so it is not a quiet moment. */
const BUSY_PERCENT = 10

const Rest = z.strictObject({ at: z.number(), cpuPercent: z.number(), memoryUsed: z.number(), disturbed: z.string().nullable() })
const Kept = z.record(z.string(), z.strictObject({ at: z.number(), before: Rest.nullable(), after: Rest.nullable() }))
type Kept = z.output<typeof Kept>

export interface MeasureDeps {
  file: string
  sample(ms: number): Promise<Outcome<ProcessSample>>
  /** ms UTC of the last start of Windows. */
  bootedAt(): Promise<number>
  now(): number
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

export function restOf(s: ProcessSample): RestSample {
  const top = s.rows.reduce<ProcessSample['rows'][number] | null>((a, b) => (a && a.cpuPercent >= b.cpuPercent ? a : b), null)
  return { at: s.at, cpuPercent: s.cpuPercent, memoryUsed: s.memoryUsed, disturbed: top && top.cpuPercent >= BUSY_PERCENT ? top.name : null }
}

export function createMeasure(d: MeasureDeps) {
  const kept = jsonFile<Kept>({ file: d.file, schema: Kept, empty: {}, log: d.log })
  let timer: NodeJS.Timeout | null = null
  let queue: Promise<unknown> = Promise.resolve()

  const measure = (id: string, side: 'before' | 'after'): Promise<void> => {
    const next = queue.then(async () => {
      const r = await d.sample(SAMPLE_MS)
      const entry = kept.get()[id]
      if (!r.ok || !entry) return
      const rest = restOf(r.value)
      // A quiet moment is worth more than a later busy one.
      if (entry[side] && !entry[side].disturbed && rest.disturbed) return
      await kept.change((now) => ({ ...now, [id]: { ...entry, [side]: rest } }))
    })
    queue = next.catch((e: unknown) => d.log('warn', 'nie udało się zapisać pomiaru', e))
    return queue as Promise<void>
  }

  /** Measures „after” for the changes that have waited for a start of Windows, and comes back while some still wait. */
  const catchUp = async (): Promise<void> => {
    const open = Object.entries(kept.get()).filter(([, m]) => !m.after || m.after.disturbed)
    if (open.length === 0) return
    const booted = await d.bootedAt()
    const waits = open.filter(([, m]) => m.at < booted)
    if (waits.length === 0) return
    if (d.now() - booted >= SETTLED_MS) for (const [id] of waits) await measure(id, 'after')
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void catchUp(), AGAIN_MS)
    timer.unref()
  }

  return {
    changed: async (id: string, at: number): Promise<void> => {
      try {
        await kept.change((now) => ({ ...now, [id]: { at, before: null, after: null } }))
      } catch (e) {
        d.log('warn', 'nie udało się zapisać pomiaru', e)
        return
      }
      return measure(id, 'before')
    },
    of: (id: string): { before: RestSample | null; after: RestSample | null } => {
      const entry = kept.get()[id]
      return { before: entry?.before ?? null, after: entry?.after ?? null }
    },
    catchUp,
    dispose: (): void => {
      if (timer) clearTimeout(timer)
    }
  }
}
