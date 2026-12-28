/** The scans kept on the disk (docs/kontrakty.md 4): `<id>.rss.gz` and its summary `<id>.json`. Runs in the scan thread. */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { z } from 'zod'
import type { ScanSummary } from '@shared/api'

export const KEEP_SCANS = 8
/** The last ones stay whatever their age: they are what the user has just looked at. */
export const KEEP_NEWEST = 4
export const WEEK_MS = 7 * 24 * 60 * 60_000

/** Two scans belong to one disk by its serial number; a network folder may have none, then by its path. */
export const diskKey = (v: { serial: string; path: string; kind: string }): string => (v.kind === 'internal' && v.serial ? v.serial : v.path.toLowerCase())

/**
 * Which scans to remove, given the times of one disk's scans, newest first. The newest four stay. The others are thinned
 * where they lie closest together, so that „co urosło w tym tygodniu” always finds one from about a week ago, however
 * often the user scans.
 */
export function toRemove(times: readonly number[]): number[] {
  const left = times.map((time, at) => ({ time, at }))
  const out: number[] = []
  while (left.length > KEEP_SCANS) {
    let worst = -1
    let gap = Infinity
    for (let i = KEEP_NEWEST; i < left.length; i++) {
      const last = i === left.length - 1
      // The oldest one may go only when the next is old enough to compare a week with.
      if (last && left[0]!.time - left[i - 1]!.time < WEEK_MS) continue
      const g = last ? left[i - 1]!.time - left[i]!.time : left[i - 1]!.time - left[i + 1]!.time
      if (g < gap) {
        gap = g
        worst = i
      }
    }
    if (worst < 0) worst = left.length - 2
    out.push(left.splice(worst, 1)[0]!.at)
  }
  return out
}

const summarySchema = z.object({
  id: z.string(),
  volume: z.object({ path: z.string(), serial: z.string(), kind: z.enum(['internal', 'network']) }).loose(),
  startedAt: z.number(),
  finishedAt: z.number(),
  files: z.number(),
  folders: z.number(),
  balance: z.object({ usedByWindows: z.number(), files: z.number(), accounts: z.number(), unexplained: z.number(), changedDuring: z.number(), complete: z.boolean(), reasons: z.array(z.string()) })
})

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

export class ScanHistory {
  constructor(private readonly dir: string) {
    mkdirSync(dir, { recursive: true })
    // Left behind by a program closed in the middle of a write or of a walk of folders.
    for (const f of readdirSync(dir)) if (f.endsWith('.tmp') || f.endsWith('.rss')) rmSync(join(dir, f), { force: true })
  }

  private file(id: string, ext: string): string {
    if (!ID.test(id)) throw new Error('Nie ma takiego skanu.')
    return join(this.dir, id + ext)
  }

  list(): ScanSummary[] {
    const out: ScanSummary[] = []
    for (const f of readdirSync(this.dir)) {
      if (!f.endsWith('.json')) continue
      const id = f.slice(0, -5)
      try {
        const parsed = summarySchema.parse(JSON.parse(readFileSync(join(this.dir, f), 'utf8'))) as unknown as ScanSummary
        if (parsed.id === id && ID.test(id) && existsSync(this.file(id, '.rss.gz'))) out.push(parsed)
      } catch {
        // An unreadable summary: the scan is not shown rather than shown with made-up numbers.
      }
    }
    return out.sort((a, b) => b.finishedAt - a.finishedAt)
  }

  read(id: string): Uint8Array {
    return gunzipSync(readFileSync(this.file(id, '.rss.gz')))
  }

  /** The bytes first, the summary last: a scan is on the list only when it is whole. */
  save(summary: ScanSummary, bytes: Uint8Array): void {
    const write = (ext: string, data: Uint8Array | string): void => {
      const to = this.file(summary.id, ext)
      writeFileSync(to + '.tmp', data)
      renameSync(to + '.tmp', to)
    }
    write('.rss.gz', gzipSync(bytes, { level: 1 }))
    write('.json', JSON.stringify(summary))
    const same = this.list().filter((s) => diskKey(s.volume) === diskKey(summary.volume))
    for (const i of toRemove(same.map((s) => s.finishedAt))) this.remove(same[i]!.id)
  }

  remove(id: string): void {
    rmSync(this.file(id, '.json'), { force: true })
    rmSync(this.file(id, '.rss.gz'), { force: true })
  }

  bytes(): number {
    return readdirSync(this.dir).reduce((sum, f) => sum + statSync(join(this.dir, f)).size, 0)
  }
}
