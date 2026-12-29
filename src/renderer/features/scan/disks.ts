/** The disks of the page: what Windows lists now, joined with the disks the history remembers. */
import type { ScanSummary, VolumeInfo } from '@shared/api'
import type { Owner } from '@shared/owner'
import { diskKey, type ScanVolume } from '@shared/scanFormat'

export interface DiskEntry {
  key: string
  /** Null: the disk has scans but is not connected now. */
  volume: VolumeInfo | null
  info: ScanVolume
  last: ScanSummary | null
}

export { diskKey }

export const scansOf = (scans: ReadonlyArray<ScanSummary>, key: string): ScanSummary[] => scans.filter((s) => diskKey(s.volume) === key).sort((a, b) => b.finishedAt - a.finishedAt)

const WEEK = 7 * 24 * 60 * 60_000
/** „W tym tygodniu” (D39): the newest scan at least 7 days older than the one on view; null = there is none. */
export const weekBefore = (older: ReadonlyArray<ScanSummary>, finishedAt: number): ScanSummary | null =>
  older.reduce<ScanSummary | null>((best, s) => (s.finishedAt <= finishedAt - WEEK && s.finishedAt > (best?.finishedAt ?? -Infinity) ? s : best), null)
/** From when on a new scan will have one a week older; `oldest` = when the first scan of the disk ended. */
export const weekFrom = (oldest: number): number => oldest + WEEK

export function diskList(volumes: ReadonlyArray<VolumeInfo>, scans: ReadonlyArray<ScanSummary>): DiskEntry[] {
  const out: DiskEntry[] = volumes.map((v) => ({ key: diskKey(v), volume: v, info: v, last: scansOf(scans, diskKey(v))[0] ?? null }))
  const have = new Set(out.map((d) => d.key))
  for (const s of [...scans].sort((a, b) => b.finishedAt - a.finishedAt)) {
    const key = diskKey(s.volume)
    if (have.has(key)) continue
    have.add(key)
    out.push({ key, volume: null, info: s.volume, last: s })
  }
  return out
}

/** A program here may be installed on a network disk, but a folder with its data there is of another computer's program. */
export const ownerOn = <T>(volume: ScanVolume, owner: Owner<T> | null): Owner<T> | null => (volume.kind === 'network' && owner?.how === 'dane' ? null : owner)

/** „C:” for a disk with a letter, the path for a network folder without one. */
export const diskName = (v: { letter: string | null; path: string }): string => (v.letter ? `${v.letter}:` : v.path)
