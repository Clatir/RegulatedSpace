/**
 * The quiet moment before and after a change (D17). A change of what starts with Windows works from the next start, so
 * „before” can be measured right after the click, and „after” once Windows has started again.
 */
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import type { Outcome } from '@shared/api'
import type { ProcessSample, RestSample } from '@shared/slow'
import { writeFileAtomic } from '../atomic'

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
  bootedAt(): number
  now(): number
  log(level: 'info' | 'warn' | 'error', msg: string, e?: unknown): void
}

export function restOf(s: ProcessSample): RestSample {
  const top = s.rows.reduce<ProcessSample['rows'][number] | null>((a, b) => (a && a.cpuPercent >= b.cpuPercent ? a : b), null)
  return { at: s.at, cpuPercent: s.cpuPercent, memoryUsed: s.memoryUsed, disturbed: top && top.cpuPercent >= BUSY_PERCENT ? top.name : null }
}

export function createMeasure(d: MeasureDeps) {
  let kept: Kept = {}
  try {
    kept = Kept.parse(JSON.parse(readFileSync(d.file, 'utf8')))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') d.log('warn', 'pomiary przed zmianami są nieczytelne, zaczynam nowe', e)
  }
  let timer: NodeJS.Timeout | null = null
  let queue: Promise<unknown> = Promise.resolve()

  const measure = (id: string, side: 'before' | 'after'): Promise<void> => {
    const next = queue.then(async () => {
      const r = await d.sample(SAMPLE_MS)
      const entry = kept[id]
      if (!r.ok || !entry) return
      const rest = restOf(r.value)
      // A quiet moment is worth more than a later busy one.
      if (entry[side] && !entry[side].disturbed && rest.disturbed) return
      kept = { ...kept, [id]: { ...entry, [side]: rest } }
      await writeFileAtomic(d.file, JSON.stringify(kept))
    })
    queue = next.catch((e: unknown) => d.log('warn', 'nie udało się zapisać pomiaru', e))
    return queue as Promise<void>
  }

  /** Measures „after” for the changes that have waited for a start of Windows, and comes back while some still wait. */
  const catchUp = async (): Promise<void> => {
    const booted = d.bootedAt()
    const waits = Object.entries(kept).filter(([, m]) => m.at < booted && (!m.after || m.after.disturbed))
    if (waits.length === 0) return
    if (d.now() - booted >= SETTLED_MS) for (const [id] of waits) await measure(id, 'after')
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void catchUp(), AGAIN_MS)
    timer.unref()
  }

  return {
    changed: (id: string, at: number): Promise<void> => {
      kept = { ...kept, [id]: { at, before: null, after: null } }
      return measure(id, 'before')
    },
    of: (id: string): { before: RestSample | null; after: RestSample | null } => ({ before: kept[id]?.before ?? null, after: kept[id]?.after ?? null }),
    catchUp,
    dispose: (): void => {
      if (timer) clearTimeout(timer)
    }
  }
}
