/**
 * What the window already knows about moving a place away, so that such an entry is off with its reason. The agent has
 * the last word on every path (docs/kontrakty.md 9).
 */
import type { NodeRow } from '@shared/api'
import { MACHINE_WHY, PROGRAM_WHY } from '@shared/files'
import { serverWords } from '@shared/net'
import { F, type ScanVolume } from '@shared/scanFormat'

export const isCloud = (row: NodeRow): boolean => (row.flags & (F.CLOUD | F.RECALL)) !== 0

/** Elsewhere „programy” only means that the name ends with .exe or .dll, as an old installer in the downloads does. */
const OF_PROGRAMS = /^[a-z]:\\(program files( \(x86\))?|programdata|users\\[^\\]+\\appdata)(\\|$)/i

/** Only the user's own files: a program or Windows would stop working (docs/specyfikacja.md 12). */
export function moveReason(row: NodeRow, volume: ScanVolume): string | null {
  if (row.gone) return 'Usunięte trwale po tym skanie.'
  if (row.inBin) return 'Już jest w kwarantannie.'
  if (row.keep) return 'Oznaczone „nie ruszać”.'
  if (row.flags & F.SURROGATE) return 'To dowiązanie do innego miejsca.'
  if (volume.kind !== 'network' && volume.fs.toUpperCase() !== 'NTFS') return 'Z tego dysku program nie umie przenosić.'
  const servers = volume.kind === 'network' ? serverWords(row.path) : null
  if (servers) return servers
  if (row.kind === 'system') return 'To plik Windowsa. Po przeniesieniu przestałby działać.'
  if (row.kind === 'gry' || (row.kind === 'programy' && OF_PROGRAMS.test(row.path))) return PROGRAM_WHY
  if (row.kind === 'maszyny') return MACHINE_WHY
  if (row.kind === 'kosz') return 'To leży w Koszu.'
  return null
}

export function cloudReason(row: NodeRow, volume?: ScanVolume): string | null {
  if (volume?.kind === 'network') return 'Treść tylko w chmurze zostawia się w folderach chmury na dyskach tego komputera, nie na dysku sieciowym.'
  if (row.keep) return 'Oznaczone „nie ruszać”.'
  if (row.alloc > 0) return null
  return row.dir ? 'Wszystko tutaj jest już tylko w chmurze.' : 'Ten plik jest już tylko w chmurze.'
}
