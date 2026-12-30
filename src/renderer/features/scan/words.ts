/** Plain words for what the engine marks: flags of a row, phases of a scan, why a place was skipped. */
import type { CrowdPlace, NodeRow, ScanProgress } from '@shared/api'
import { counted, formatSize, plural } from '@shared/format'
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

/** The sum over what „Szukaj” found. A file is counted at its main name, also when only a further one was found (T434). */
export function searchWords({ found, links, bytes }: { found: number; links: number; bytes: number }): string {
  const further = links ? counted(links, 'dalsza nazwa', 'dalsze nazwy', 'dalszych nazw') : ''
  const files = found > links ? counted(found - links, 'pozycja', 'pozycje', 'pozycji') : ''
  const where = !links ? '' : ` Miejsce ${files ? `${plural(links, 'dalszej nazwy', 'dalszych nazw', 'dalszych nazw')} ` : ''}liczy się przy głównej nazwie pliku.`
  return `${[files, further].filter(Boolean).join(' i ')}, razem na dysku ${formatSize(bytes)}.${where}`
}

/** The sum over „Małe pliki”: the places take room only with what lies on this disk. */
export function crowdsWords(crowds: readonly CrowdPlace[]): string {
  const sum = (of: (c: CrowdPlace) => number): number => crowds.reduce((a, c) => a + of(c), 0)
  const here = sum((c) => c.here)
  const away = sum((c) => c.row.files) - here
  const files = (n: number): string => counted(n, 'plik', 'pliki', 'plików')
  return `${counted(crowds.length, 'folder', 'foldery', 'folderów')}, ${crowds.length === 1 ? 'w którym' : 'w których'} leży co najmniej 1000 małych plików: razem ${files(here)}, ${formatSize(sum((c) => c.row.alloc))}. Z tego ${formatSize(sum((c) => c.lost))} to puste końcówki, bo każdy plik zajmuje na dysku całe klastry.${away ? ` Tylko w chmurze: jeszcze ${files(away)}.` : ''}`
}

const PHASE: Record<ScanProgress['phase'], string> = {
  starting: 'Zaczynam skan',
  waiting: 'Czeka na inny dysk',
  mft: 'Czytam spis plików',
  changes: 'Sprawdzam zmiany z ostatnich minut',
  names: 'Układam foldery',
  walk: 'Przechodzę foldery',
  write: 'Zapisuję wynik',
  saving: 'Zapisuję wynik',
  cancelling: 'Przerywam skan…'
}

/** A helper newer than this window may be at something this list does not have. */
export const phaseWords = (phase: ScanProgress['phase']): string => PHASE[phase] ?? 'Skanuję dysk'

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
    case 'link':
      return skip.detail || 'skrót serwera do innego miejsca'
  }
}
