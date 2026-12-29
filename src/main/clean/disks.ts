/** Which scans the cleaning may count (docs/kontrakty.md 8): only of the disks that are in the computer now. */
import type { ScanSummary, SilentVolume, VolumeInfo } from '@shared/api'
import type { CleanCategory, Places } from '@shared/catalog/types'
import type { HelperReply } from '@shared/protocol'
import { diskKey, type ScanVolume } from '@shared/scanFormat'
import { mayOverlap, netLetters, overlapWords, ownWords, repeated, type NetLetter } from '@shared/shares'

export interface DisksNow {
  /** The newest scan of each disk that is here, by its serial number. */
  scans: string[]
  /** The disks the quarantine works on („C:”), those of them on another computer, and those without a scan. */
  here: string[]
  network: string[]
  unscanned: string[]
  /** One sentence for each disk whose scan does not count, and one when some may count twice. */
  gaps: string[]
}

/** The server of a network disk may keep its files as it likes. */
const ours = (v: ScanVolume): boolean => (v.kind === 'network' || v.fs === 'NTFS') && v.letter !== null
const nameOf = (v: { path: string }): string => v.path.slice(0, 2).toUpperCase()

/** The disks whose files another disk of the cleaning shows as well, each with that one (`repeated`). */
function twiceNow(all: readonly ScanSummary[], reply: HelperReply): Map<string, string | null> {
  const here = Array.isArray(reply.volumes) ? (reply.volumes as VolumeInfo[]) : []
  const scannedAt = new Map(here.map((v) => [nameOf(v), all.filter((s) => diskKey(s.volume) === diskKey(v)).reduce<number | null>((a, s) => Math.max(a ?? 0, s.finishedAt), null)]))
  const twice = repeated((netLetters(reply) ?? []).filter((l) => !l.silent), (letter) => scannedAt.get(`${letter}:`) ?? null)
  return new Map([...twice].map(([letter, other]) => [`${letter}:`, other && `${other}:`]))
}

/** Null = the helper did not say which disks are here. */
export function disksNow(all: readonly ScanSummary[], reply: HelperReply): DisksNow | null {
  if (!reply.ok || !Array.isArray(reply.volumes)) return null
  const twice = twiceNow(all, reply)
  const volumes = (reply.volumes as VolumeInfo[]).filter((v) => ours(v) && !twice.has(nameOf(v)))
  const silent = Array.isArray(reply.silent) ? (reply.silent as SilentVolume[]) : []
  const scans = all.filter((s) => ours(s.volume))
  const far = new Set(scans.filter((s) => s.volume.kind === 'network').map((s) => nameOf(s.volume)))
  const newest = new Map(volumes.map((v) => [nameOf(v), scans.find((s) => diskKey(s.volume) === diskKey(v))?.id]))
  const ordinary = volumes.flatMap((v) => (v.kind !== 'network' && v.letter && newest.get(nameOf(v)) ? [v.letter.toUpperCase()] : []))
  const shareOf = (disk: string): Partial<NetLetter> => netLetters(reply)?.find((l) => `${l.letter}:` === disk) ?? {}
  const gaps = [...new Set(scans.map((s) => nameOf(s.volume)))].flatMap((disk) => {
    if (newest.get(disk)) return []
    const other = twice.get(disk)
    if (other !== undefined) return [other ? `Dysk ${disk} pokazuje te same pliki co dysk ${other}, więc jego skan nie jest tu liczony drugi raz.` : `Dysk ${disk} to folder tego komputera, więc jego skan nie jest tu liczony. ${ownWords(shareOf(disk), ordinary)}`]
    const quiet = silent.find((v) => nameOf(v) === disk)
    if (quiet) return [`Dysk ${disk} teraz nie odpowiada, więc jego skan nie jest tu liczony. ${quiet.detail}`]
    if (newest.has(disk)) return [`Pod literą ${disk} jest teraz inny dysk niż podczas skanu, więc tamten skan nie jest tu liczony.`]
    return [far.has(disk) ? `Dysk sieciowy ${disk} nie jest teraz podłączony, więc jego skan nie jest tu liczony.` : `Dysku ${disk} nie ma teraz w komputerze, więc jego skan nie jest tu liczony.`]
  })
  const both = overlapWords(mayOverlap((netLetters(reply) ?? []).filter((l) => newest.get(`${l.letter}:`))))
  if (both) gaps.push(both)
  return { scans: [...newest.values()].filter((id) => id !== undefined), here: [...newest.keys()], network: volumes.filter((v) => v.kind === 'network').map(nameOf), unscanned: [...newest].filter(([, id]) => !id).map(([disk]) => disk), gaps }
}

/** Does the cleaning count the disk of this scan: is it here, and does the quarantine work on it? It need not be its newest scan. */
export function isCounted(all: readonly ScanSummary[], id: string, reply: HelperReply): boolean {
  const v = all.find((s) => s.id === id)?.volume
  return !!v && ours(v) && !twiceNow(all, reply).has(nameOf(v)) && reply.ok && Array.isArray(reply.volumes) && (reply.volumes as VolumeInfo[]).some((n) => ours(n) && diskKey(n) === diskKey(v))
}

/** Which disk has the letter of this path now; undefined = the helper did not say. */
export function diskAt(path: string, reply: HelperReply): string | undefined {
  const v = reply.ok && Array.isArray(reply.volumes) ? (reply.volumes as VolumeInfo[]).find((n) => n.letter !== null && nameOf(n) === nameOf({ path })) : undefined
  return v && diskKey(v)
}

/** The disks the patterns of a category are about. */
export function disksOf(c: CleanCategory, places: Places, { here, network }: Pick<DisksNow, 'here' | 'network'>): string[] {
  const all = c.places.flatMap((p) => {
    const token = /^%([A-Z]+)%/.exec(p)![1]!
    if (token === 'DRIVE') return here
    if (token === 'BIN') return here.filter((disk) => !network.includes(disk))
    return [(token === 'SYSTEMDRIVE' ? places.WINDIR : places[token as 'WINDIR']).slice(0, 2).toUpperCase()]
  })
  return [...new Set(all)].sort()
}

const listed = (disks: readonly string[]): string => (disks.length > 1 ? `${disks.slice(0, -1).join(', ')} i ${disks.at(-1)}` : (disks[0] ?? ''))
export const needScan = (disks: readonly string[]): string => `Potrzebny jest skan ${disks.length > 1 ? 'dysków' : 'dysku'} ${listed(disks)}.`
export const withoutBin = (disks: readonly string[]): string => `Bez ${disks.length > 1 ? 'dysków sieciowych' : 'dysku sieciowego'} ${listed(disks)}, bo Windows nie ma na ${disks.length > 1 ? 'nich' : 'nim'} Kosza.`
export const withoutScan = (disks: readonly string[]): string => (disks.length > 1 ? `Bez dysków ${listed(disks)}, bo nie ma ich skanów.` : `Bez dysku ${listed(disks)}, bo nie ma jego skanu.`)
