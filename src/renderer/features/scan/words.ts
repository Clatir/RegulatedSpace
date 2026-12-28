/** Plain words for what the engine marks: flags of a row, phases of a scan, why a place was skipped. */
import type { NodeRow, ScanProgress } from '@shared/api'
import { plural } from '@shared/format'
import { F, type ScanSkip } from '@shared/scanFormat'

/** The short marks of a row. */
export function flagWords(row: NodeRow): string[] {
  const f = row.flags
  const out: string[] = []
  if (row.inBin) out.push('w kwarantannie')
  if (row.gone) out.push('usunięte')
  if (row.keep) out.push('nie ruszać')
  if (f & F.DENIED) out.push('nieodczytany')
  if (f & F.SURROGATE) out.push('dowiązanie')
  if (f & F.RECALL) out.push('tylko w chmurze')
  else if (f & F.CLOUD) out.push('w chmurze')
  if (f & F.COMPRESSED) out.push('skompresowany')
  if (f & F.WOF) out.push('skompresowany przez Windows')
  if (f & F.ENCRYPTED) out.push('zaszyfrowany')
  if (row.otherNames > 0) out.push(`ta sama treść pod ${row.otherNames} ${plural(row.otherNames, 'inną nazwą', 'innymi nazwami', 'innymi nazwami')}`)
  return out
}

/** A sentence for what could surprise in the numbers of a row. */
export function warningFor(row: NodeRow): string | null {
  const f = row.flags
  if (f & F.DENIED) return 'Tego folderu nie udało się odczytać, więc nie wiadomo, ile zajmuje.'
  if (f & F.LINK) return 'Ta nazwa nie zajmuje miejsca: treść liczy się przy innej nazwie tego samego pliku.'
  if (f & F.SURROGATE) return 'To dowiązanie prowadzi w inne miejsce. Skan przez nie tam nie zagląda, więc nic nie liczy się dwa razy.'
  if (f & F.RECALL) return 'Treść tego pliku jest tylko w chmurze. Otwarcie go ją pobierze.'
  return null
}

const PHASE: Record<ScanProgress['phase'], string> = {
  starting: 'Zaczynam skan',
  waiting: 'Czeka na inny dysk',
  mft: 'Czytam spis plików',
  names: 'Układam foldery',
  walk: 'Przechodzę foldery',
  write: 'Zapisuję wynik',
  saving: 'Zapisuję wynik'
}

export const phaseWords = (phase: ScanProgress['phase']): string => PHASE[phase]

export function skipWords(skip: ScanSkip): string {
  switch (skip.reason) {
    case 'denied':
      return 'brak prawa odczytu'
    case 'damaged':
      // The engine says in a sentence what exactly did not read.
      return skip.detail || 'nieczytelny wpis w spisie plików'
    case 'busy':
      return 'zajęte przez inny program'
    case 'changed':
      return 'zniknęło w trakcie skanu'
    case 'offline':
      return 'dysk sieciowy przestał odpowiadać'
    case 'too-many':
      return `lista jest ucięta, dalej jest jeszcze ${skip.detail}`
  }
}
