/** Which scans the cleaning may count (docs/kontrakty.md 8): only of the disks that are in the computer now. */
import type { ScanSummary, SilentVolume, VolumeInfo } from '@shared/api'
import type { CleanCategory, Places } from '@shared/catalog/types'
import type { HelperReply } from '@shared/protocol'
import { diskKey, type ScanVolume } from '@shared/scanFormat'

export interface DisksNow {
  /** The newest scan of each disk that is here, by its serial number. */
  scans: string[]
  /** The disks the quarantine and the bin work on („C:”), and those of them without a scan. */
  here: string[]
  unscanned: string[]
  /** One sentence for each disk whose scan does not count. */
  gaps: string[]
}

const ours = (v: ScanVolume): boolean => v.fs === 'NTFS' && v.kind === 'internal' && v.letter !== null
const nameOf = (v: { path: string }): string => v.path.slice(0, 2).toUpperCase()

/** Null = the helper did not say which disks are here. */
export function disksNow(all: readonly ScanSummary[], reply: HelperReply): DisksNow | null {
  if (!reply.ok || !Array.isArray(reply.volumes)) return null
  const volumes = (reply.volumes as VolumeInfo[]).filter(ours)
  const silent = Array.isArray(reply.silent) ? (reply.silent as SilentVolume[]) : []
  const scans = all.filter((s) => ours(s.volume))
  const newest = new Map(volumes.map((v) => [nameOf(v), scans.find((s) => diskKey(s.volume) === diskKey(v))?.id]))
  const gaps = [...new Set(scans.map((s) => nameOf(s.volume)))].flatMap((disk) => {
    if (newest.get(disk)) return []
    const quiet = silent.find((v) => nameOf(v) === disk)
    if (quiet) return [`Dysk ${disk} teraz nie odpowiada, więc jego skan nie jest tu liczony. ${quiet.detail}`]
    if (newest.has(disk)) return [`Pod literą ${disk} jest teraz inny dysk niż podczas skanu, więc tamten skan nie jest tu liczony.`]
    return [`Dysku ${disk} nie ma teraz w komputerze, więc jego skan nie jest tu liczony.`]
  })
  return { scans: [...newest.values()].filter((id) => id !== undefined), here: [...newest.keys()], unscanned: [...newest].filter(([, id]) => !id).map(([disk]) => disk), gaps }
}

/** Does the cleaning count the disk of this scan: is it here, inside the computer and NTFS? It need not be its newest scan. */
export function isCounted(all: readonly ScanSummary[], id: string, reply: HelperReply): boolean {
  const v = all.find((s) => s.id === id)?.volume
  return !!v && ours(v) && reply.ok && Array.isArray(reply.volumes) && (reply.volumes as VolumeInfo[]).some((n) => ours(n) && diskKey(n) === diskKey(v))
}

/** Which disk has the letter of this path now; undefined = the helper did not say. */
export function diskAt(path: string, reply: HelperReply): string | undefined {
  const v = reply.ok && Array.isArray(reply.volumes) ? (reply.volumes as VolumeInfo[]).find((n) => n.letter !== null && nameOf(n) === nameOf({ path })) : undefined
  return v && diskKey(v)
}

/** The disks the patterns of a category are about. */
export function disksOf(c: CleanCategory, places: Places, here: readonly string[]): string[] {
  const all = c.places.flatMap((p) => {
    const token = /^%([A-Z]+)%/.exec(p)![1]!
    if (token === 'DRIVE' || token === 'BIN') return here
    return [(token === 'SYSTEMDRIVE' ? places.WINDIR : places[token as 'WINDIR']).slice(0, 2).toUpperCase()]
  })
  return [...new Set(all)].sort()
}

const listed = (disks: readonly string[]): string => (disks.length > 1 ? `${disks.slice(0, -1).join(', ')} i ${disks.at(-1)}` : (disks[0] ?? ''))
export const needScan = (disks: readonly string[]): string => `Potrzebny jest skan ${disks.length > 1 ? 'dysków' : 'dysku'} ${listed(disks)}.`
export const withoutScan = (disks: readonly string[]): string => (disks.length > 1 ? `Bez dysków ${listed(disks)}, bo nie ma ich skanów.` : `Bez dysku ${listed(disks)}, bo nie ma jego skanu.`)
