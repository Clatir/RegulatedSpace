/** The disks of the page: what Windows lists now, joined with the disks the history remembers. */
import type { ScanSummary, VolumeInfo } from '@shared/api'
import type { ScanVolume } from '@shared/scanFormat'

export interface DiskEntry {
  key: string
  /** Null: the disk has scans but is not connected now. */
  volume: VolumeInfo | null
  info: ScanVolume
  last: ScanSummary | null
}

/** The same rule as the history's: a disk by its serial number, a network folder without one by its path. */
export const diskKey = (v: { serial: string; path: string; kind: string }): string => (v.kind === 'internal' && v.serial ? v.serial : v.path.toLowerCase())

export const scansOf = (scans: ReadonlyArray<ScanSummary>, key: string): ScanSummary[] => scans.filter((s) => diskKey(s.volume) === key).sort((a, b) => b.finishedAt - a.finishedAt)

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

/** „C:” for a disk with a letter, the path for a network folder without one. */
export const diskName = (v: { letter: string | null; path: string }): string => (v.letter ? `${v.letter}:` : v.path)
