import type { NodeRow } from '@shared/api'
import type { CloudFreed, Relocated, Relocation } from '@shared/files'
import { counted, formatSize } from '@shared/format'
import { F } from '@shared/scanFormat'

const PHASE: Record<Relocation['phase'], string> = {
  check: 'Sprawdzam pliki',
  copy: 'Kopiuję',
  compare: 'Porównuję kopię z oryginałem',
  quarantine: 'Oddaję oryginał do kwarantanny'
}
export const phaseWords = (p: Relocation | null): string => (p ? PHASE[p.phase] : 'Zaczynam')
/** Null = nobody knows yet how much there is. */
export const percentOf = (p: Relocation | null): number | null => (p && p.total > 0 ? (100 * p.done) / p.total : null)

const files = (n: number): string => counted(n, 'plik', 'pliki', 'plików')

const TITLE: Record<Exclude<Relocated['original'], 'bin'>, string> = {
  place: 'Kopia gotowa, oryginał został',
  changed: 'Kopia gotowa, ale oryginał się zmienił',
  unknown: 'Kopia gotowa, nie wiadomo, gdzie jest oryginał'
}
const NOT_AWAY: Record<Exclude<Relocated['original'], 'bin'>, string> = {
  place: 'Kopia jest gotowa, ale oryginał został na swoim miejscu, więc są teraz dwie.',
  changed: 'Kopia jest gotowa, ale nie ma ostatniej zmiany: oryginał z tą zmianą leży w kwarantannie. Przywróć go, zanim ją opróżnisz.',
  unknown: 'Kopia jest gotowa, ale nie wiadomo, gdzie jest oryginał. Zanim coś usuniesz, zajrzyj na jego miejsce i do kwarantanny: ta kopia może być jedyna.'
}
export const movedTitle = (r: Relocated, name: string): string => (r.original === 'bin' ? `Przeniesiono „${name}”` : TITLE[r.original])

export function movedWords(r: Relocated): string {
  if (r.original !== 'bin') return `${NOT_AWAY[r.original]} ${r.why ?? ''}`.trimEnd()
  const back = r.shared ? 'Miejsce po części plików nie wróci, bo mają jeszcze inne nazwy.' : 'Miejsce na starym dysku wróci dopiero po opróżnieniu kwarantanny.'
  return `Kopia jest zgodna z oryginałem: ${files(r.files)}, ${formatSize(r.bytes)}. Oryginał leży w kwarantannie. ${back}`
}

const KEPT = '„Zawsze zachowuj na tym urządzeniu”'
/** Said before the click, because it stays so after the space is back; null = the scan saw no such mark on this file. */
export function pinWords(row: NodeRow): string | null {
  const why = 'bo inaczej chmura nie zwolni miejsca.'
  if (row.flags & F.PINNED) return `${row.dir ? 'Ten folder' : 'Ten plik'} jest oznaczony ${KEPT}. Program zdejmie to oznaczenie${row.dir ? ' z niego i z tego, co jest w środku' : ''}, ${why}`
  return row.dir ? `Jeśli coś w tym folderze jest oznaczone ${KEPT}, program zdejmie to oznaczenie, ${why}` : null
}

export function freedWords(f: CloudFreed): string {
  const pins = f.unpinned ? ` Oznaczenie ${KEPT} zdjęte z: ${counted(f.unpinned, 'miejsca', 'miejsc', 'miejsc')}.` : ''
  if (!f.freed) return `${f.already && !f.skipped ? 'Wszystko było już tylko w chmurze.' : pins ? 'Żaden plik nie zwolni miejsca.' : 'Nic się nie zmieniło.'}${pins}`
  return `Tylko w chmurze zostanie: ${files(f.freed)}, teraz ${formatSize(f.bytes)} na dysku. Kiedy zwolni to miejsce, decyduje program chmury. Liczby zmieni następny skan.${pins}`
}
