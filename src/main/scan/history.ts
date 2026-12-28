/** The scans kept on the disk (docs/kontrakty.md 4): `<id>.rss.gz` and its summary `<id>.json`. Runs in the scan thread. */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { z } from 'zod'
import type { ScanSummary } from '@shared/api'
import { diskKey } from '@shared/scanFormat'

export const KEEP_SCANS = 8
/** The last ones stay whatever their age: they are what the user has just looked at. */
export const KEEP_NEWEST = 4
export const WEEK_MS = 7 * 24 * 60 * 60_000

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

const HELD = new Set(['EPERM', 'EBUSY', 'EACCES'])

/** On Windows an antivirus or the indexer holds a new file for a moment. Waiting stops only the scan thread. */
function retried<T>(op: () => T): T {
  for (let delay = 15, i = 0; ; i++, delay = Math.min(delay * 2, 500)) {
    try {
      return op()
    } catch (e) {
      if (i >= 7 || !HELD.has((e as NodeJS.ErrnoException).code ?? '')) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delay)
    }
  }
}

/** Removes when it can; what stays is removed the next time. */
function drop(file: string): void {
  try {
    rmSync(file, { force: true })
  } catch {
    // Held by another program.
  }
}

export class ScanHistory {
  /** `clean`: the start of the program. A thread that starts again later must not touch what the agent is writing. */
  constructor(
    private readonly dir: string,
    clean = true
  ) {
    mkdirSync(dir, { recursive: true })
    if (!clean) return
    // Left behind by a program closed in the middle of a write or of a walk of folders, or by a removal that got halfway.
    const have = new Set(readdirSync(dir))
    for (const f of have) if (f.endsWith('.tmp') || f.endsWith('.rss') || (f.endsWith('.rss.gz') && !have.has(f.slice(0, -7) + '.json'))) drop(join(dir, f))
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
      try {
        writeFileSync(to + '.tmp', data)
        retried(() => renameSync(to + '.tmp', to))
      } catch (e) {
        drop(to + '.tmp')
        throw e
      }
    }
    write('.rss.gz', gzipSync(bytes, { level: 1 }))
    try {
      write('.json', JSON.stringify(summary))
    } catch (e) {
      drop(this.file(summary.id, '.rss.gz'))
      throw e
    }
    const same = this.list().filter((s) => diskKey(s.volume) === diskKey(summary.volume))
    for (const i of toRemove(same.map((s) => s.finishedAt))) {
      try {
        this.remove(same[i]!.id)
      } catch {
        // The old one is held by another program. The new one is saved, and the next scan tries again.
      }
    }
  }

  /** The bytes first: when they cannot go, the scan stays on the list whole. */
  remove(id: string): void {
    retried(() => rmSync(this.file(id, '.rss.gz'), { force: true }))
    drop(this.file(id, '.json'))
  }

  bytes(): number {
    return readdirSync(this.dir).reduce((sum, f) => sum + statSync(join(this.dir, f)).size, 0)
  }
}
