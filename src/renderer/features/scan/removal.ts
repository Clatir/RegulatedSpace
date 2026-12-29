/**
 * What the disk page may offer to remove, and what its button adds up to. The service has the last word on every path
 * (docs/kontrakty.md 6); here is only what the window already knows, so that such a button is off with its reason.
 */
import type { NodeRow } from '@shared/api'
import type { BinTotals } from '@shared/bin'
import type { Owner } from '@shared/owner'
import type { ProgramRow } from '@shared/programs'
import { inMovingCopy, MOVING_NOTE } from '@shared/files'
import { formatSize } from '@shared/format'
import { serverWords } from '@shared/net'
import { quarantineFolder } from '@shared/quarantine'
import { F, type ScanVolume } from '@shared/scanFormat'
import { ownerWarning } from '../programs/owners'

const BOOT = new Set(['pagefile.sys', 'hiberfil.sys', 'swapfile.sys', 'dumpstack.log.tmp', 'bootmgr', 'bootnxt', 'boot', 'efi', 'recovery'])
/** Never taken whole; what lies inside them may be. */
const WHOLE = new Set(['program files', 'program files (x86)', 'programdata', 'users', '$recycle.bin'])

function placeReason(segments: string[], network: boolean): string | null {
  const [first = '', second = ''] = segments
  const quarantine = segments.map(quarantineFolder).find(Boolean)
  if (quarantine) return quarantine === 'obcy' ? 'Ten folder miał nazwę kwarantanny, ale nie wiadomo, kto go założył, więc program niczego w nim nie rusza. Sprawdź go w Eksploratorze.' : 'To kwarantanna programu. Opróżnisz ją na ekranie „Kwarantanna”.'
  // Elsewhere „Users” or „Boot” may be anybody's folder. Whether the server shares the disk of a Windows, only the agent can see.
  if (network) return serverWords(segments.join('\\'))
  if (first === 'windows') return 'Folder Windowsa jest zablokowany: od niego zależy działanie komputera.'
  if (first === 'system volume information') return 'Tu Windows trzyma punkty przywracania i sam nimi zarządza.'
  if (BOOT.has(first)) return 'To plik rozruchowy albo systemowy: Windows go potrzebuje.'
  if (segments.length === 1 && WHOLE.has(first)) return 'Tego folderu nie da się usunąć w całości. Wybierz coś w środku.'
  if (segments.length === 2 && first === 'users') return 'To cały profil użytkownika. Wybierz coś w środku.'
  if (first === 'program files' && second === 'windowsapps') return 'Tu leżą aplikacje ze Sklepu. Odinstalujesz je na ekranie „Programy”.'
  if (first === 'programdata' && second === 'microsoft') return 'To dane składników Windowsa.'
  return null
}

/** Why this place cannot be removed, null = it may be offered. */
export function blockReason(row: NodeRow, volume: ScanVolume): string | null {
  if (row.inBin) return 'Już jest w kwarantannie.'
  if (row.gone) return 'Usunięte trwale po tym skanie. Nowy skan pokaże obecny stan.'
  if (row.keep) return 'Oznaczone „nie ruszać”. Zdejmij oznaczenie, jeśli chcesz to usunąć.'
  if (volume.kind !== 'network' && volume.fs.toUpperCase() !== 'NTFS') return 'Ten dysk nie ma systemu plików NTFS, więc kwarantanna na nim nie działa.'
  if (row.id === 0) return 'To cały dysk.'
  if (row.flags & F.RECALL) return 'Treść jest tylko w chmurze: przeniesienie pobrałoby ją albo skasowało w chmurze.'
  if (row.flags & F.CLOUD) return 'To rzecz z chmury: przeniesienie usunęłoby ją także w chmurze.'
  const place = placeReason(row.path.slice(volume.path.length).toLowerCase().split('\\').filter(Boolean), volume.kind === 'network')
  if (place) return place
  if (row.flags & F.DENIED) return 'Tego folderu nie udało się odczytać, więc nie wiadomo, co w nim jest.'
  return null
}

/** The chosen places without those that lie in another chosen folder: each thing goes, and counts, once. */
export function outermost(rows: readonly NodeRow[]): NodeRow[] {
  const unique = [...new Map(rows.map((r) => [r.id, r])).values()]
  const bare = (path: string): string => path.toLowerCase().replace(/\\+$/, '')
  // Thousands may be chosen at once: each looks up its own folders instead of all the others.
  const folders = new Set(unique.filter((r) => r.dir).map((r) => bare(r.path)))
  const within = (path: string): boolean => {
    for (let cut = path.lastIndexOf('\\'); cut > 0; cut = path.lastIndexOf('\\', cut - 1)) if (folders.has(path.slice(0, cut))) return true
    return false
  }
  return unique.filter((r) => !within(bare(r.path)))
}

/** The same sum the main process makes of these places, from the same numbers of the scan. */
export const removalTotals = (rows: readonly NodeRow[]): BinTotals => rows.reduce((a, r) => ({ files: a.files + r.files, bytes: a.bytes + r.alloc }), { files: 0, bytes: 0 })

/** WSL and Docker keep a whole system in one file that looks like a leftover. */
const MACHINE = 'To dysk maszyny wirtualnej: razem z nim znika wszystko, co jest w środku, a maszyna się nie uruchomi.'
/** The person's own code often has no other copy, and nothing here can tell. What a tool made again (node_modules) is told apart by nobody either. */
const CODE = 'To folder z kodem albo projektem. Sprawdź, czy masz jego kopię: program tego nie wie.'

const namesNote = (row: NodeRow): string | false => {
  if (row.otherNames > 0) return 'Ta sama treść ma inne nazwy: miejsce nie wróci, dopóki one zostają.'
  return !!row.outside && `Część plików ma inne nazwy poza tym folderem: ${formatSize(row.outside)} nie wróci, dopóki one zostają.`
}

/** What to know before this place goes, besides its size. */
export const removalNote = (row: NodeRow, owner: Owner<ProgramRow> | null): string | undefined =>
  [inMovingCopy(row.path) && MOVING_NOTE, row.kind === 'maszyny' && MACHINE, row.dir && row.kind === 'kod' && CODE, owner && ownerWarning(owner), namesNote(row)].filter(Boolean).join(' ') || undefined

/** Whether something of what these places take stays taken under another name. */
export const staysTaken = (rows: readonly NodeRow[]): boolean => rows.some((r) => namesNote(r) !== false)
