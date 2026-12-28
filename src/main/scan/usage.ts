/** How full each disk was, one point a day, written down when the program reads the list of disks (never in the background). */
import { z } from 'zod'
import type { UsagePoint } from '@shared/api'
import type { VolumeInfo } from '@shared/protocol'
import { diskKey } from '@shared/scanFormat'
import { jsonFile } from '../jsonFile'

/** Over two years of days. */
const KEEP = 800
/** Before the program was made. */
const BORN = Date.UTC(2026, 0, 1)
const Point = z.object({ at: z.number(), used: z.number(), total: z.number() })
const File = z.record(z.string(), z.array(Point))

const day = (ms: number): string => new Date(ms).toDateString()

export interface UsageLog {
  note(volumes: readonly VolumeInfo[]): Promise<void>
  of(key: string): UsagePoint[]
}

export function createUsageLog(o: { file: string; log: (level: 'warn', msg: string, e?: unknown) => void; now?: () => number }): UsageLog {
  const file = jsonFile({ file: o.file, schema: File, empty: {}, log: o.log })
  const now = o.now ?? Date.now
  return {
    of: (key) => file.get()[key] ?? [],
    note: async (volumes) => {
      const at = now()
      // A computer whose clock lost its battery wakes up years back: a point from there would spoil the whole line.
      if (at < BORN) return
      const news = volumes.filter((v) => {
        if (v.kind === 'network' || !(v.totalBytes > 0)) return false
        const last = file.get()[diskKey(v)]?.at(-1)
        return !last || day(last.at) !== day(at) || last.used !== v.usedBytes
      })
      if (!news.length) return
      await file.change((all) => {
        const next = { ...all }
        for (const v of news) {
          const points = next[diskKey(v)] ?? []
          // The day keeps its last number. A clock set back must not leave points out of order.
          const others = points.filter((p) => day(p.at) !== day(at))
          next[diskKey(v)] = [...others, { at, used: v.usedBytes, total: v.totalBytes }].sort((a, b) => a.at - b.at).slice(-KEEP)
        }
        return next
      })
    }
  }
}
