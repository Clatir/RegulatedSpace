/**
 * The scans kept on the disk (docs/kontrakty.md 4): `<id>.rss.zst` and its summary `<id>.json`. Versions before 1.2 packed them as
 * `<id>.rss.gz`; those stay and open as before. Runs in the scan thread.
 */
import { existsSync, mkdirSync, promises, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { constants, gunzipSync, zstdCompress, zstdDecompressSync, type ZstdOptions } from 'node:zlib'
import { z } from 'zod'
import type { DamagedScan, ScanSummary } from '@shared/api'
import { diskKey } from '@shared/scanFormat'
import { retriedSync } from '../atomic'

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

const pack = promisify<Uint8Array, ZstdOptions, Uint8Array>(zstdCompress)
/** Without the sum of the content a changed byte would open as another number. */
const PACKING: ZstdOptions = { params: { [constants.ZSTD_c_compressionLevel]: 1, [constants.ZSTD_c_checksumFlag]: 1 } }
const PACKED = '.rss.zst'
const PACKED_BEFORE = '.rss.gz'
/** Parts of a few megabytes: of the usual 16 KB there are thousands, and putting them together takes as long as unpacking. */
const UNPACK_BYTES = 4 * 1024 * 1024

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/** Removes when it can; what stays is removed the next time. */
function drop(file: string): void {
  try {
    rmSync(file, { force: true })
  } catch {
    // Held by another program.
  }
}

export class ScanHistory {
  private unread: DamagedScan[] = []

  /** `clean`: the start of the program. A thread that starts again later must not touch what the agent is writing. */
  constructor(
    private readonly dir: string,
    clean = true
  ) {
    mkdirSync(dir, { recursive: true })
    if (!clean) return
    // Left behind by a program closed in the middle of a write or of a walk of folders, or by a removal that got halfway.
    const have = new Set(readdirSync(dir))
    for (const f of have) {
      const packed = [PACKED, PACKED_BEFORE].find((ext) => f.endsWith(ext))
      const id = f.slice(0, -5)
      const alone = packed ? !have.has(f.slice(0, -packed.length) + '.json') : f.endsWith('.json') && ID.test(id) && !have.has(id + PACKED) && !have.has(id + PACKED_BEFORE)
      if (alone || f.endsWith('.tmp') || f.endsWith('.rss')) drop(join(dir, f))
    }
  }

  private file(id: string, ext: string): string {
    if (!ID.test(id)) throw new Error('Nie ma takiego skanu.')
    return join(this.dir, id + ext)
  }

  list(): ScanSummary[] {
    const whole: ScanSummary[] = []
    this.unread = []
    for (const f of readdirSync(this.dir)) {
      const id = f.slice(0, -5)
      if (!f.endsWith('.json') || !ID.test(id)) continue
      const data = statSync(this.file(id, PACKED), { throwIfNoEntry: false }) ?? statSync(this.file(id, PACKED_BEFORE), { throwIfNoEntry: false })
      // The rest of a removed scan: the next start of the program takes it away.
      if (!data) continue
      let text: string | null = null
      try {
        text = retriedSync(() => readFileSync(join(this.dir, f), 'utf8'))
        const parsed = summarySchema.parse(JSON.parse(text)) as unknown as ScanSummary
        if (parsed.id !== id) throw new Error('opis innego skanu')
        whole.push(parsed)
      } catch {
        this.unread.push({ id, bytes: data.size, held: text === null })
      }
    }
    return whole.sort((a, b) => b.finishedAt - a.finishedAt)
  }

  /** What the last `list` could not read: not shown with made-up numbers, but not passed over in silence either. */
  damaged(): DamagedScan[] {
    return this.unread
  }

  /** Looks once more first: what was only held a moment ago is a whole scan. */
  removeDamaged(): void {
    this.list()
    for (const d of this.unread) if (!d.held) this.remove(d.id)
    this.list()
  }

  read(id: string): Uint8Array {
    const file = this.file(id, PACKED)
    return existsSync(file) ? zstdDecompressSync(readFileSync(file), { chunkSize: UNPACK_BYTES }) : gunzipSync(readFileSync(this.file(id, PACKED_BEFORE)), { chunkSize: UNPACK_BYTES })
  }

  /**
   * The bytes first, the summary last: a scan is on the list only when it is whole. Packing them and writing them down takes
   * seconds and leaves the thread free, because the window is already asking about this very scan.
   */
  async save(summary: ScanSummary, bytes: Uint8Array): Promise<void> {
    const put = async (ext: string, write: (to: string) => Promise<void> | void): Promise<void> => {
      const to = this.file(summary.id, ext)
      try {
        await write(to + '.tmp')
        retriedSync(() => renameSync(to + '.tmp', to))
      } catch (e) {
        drop(to + '.tmp')
        throw e
      }
    }
    const packed = await pack(bytes, PACKING)
    await put(PACKED, (to) => promises.writeFile(to, packed))
    try {
      await put('.json', (to) => writeFileSync(to, JSON.stringify(summary)))
    } catch (e) {
      drop(this.file(summary.id, PACKED))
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
    for (const ext of [PACKED, PACKED_BEFORE]) retriedSync(() => rmSync(this.file(id, ext), { force: true }))
    try {
      retriedSync(() => rmSync(this.file(id, '.json'), { force: true }))
    } catch {
      // Without its data it is no longer a scan; the next start removes it.
    }
  }

  bytes(): number {
    return readdirSync(this.dir).reduce((sum, f) => sum + statSync(join(this.dir, f)).size, 0)
  }
}
