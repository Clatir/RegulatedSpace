import type { CloudFreed, Relocated, Relocation } from '@shared/files'
import { counted, formatSize } from '@shared/format'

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
  unknown: 'Kopia jest gotowa, ale nie wiadomo, czy oryginał leży w kwarantannie, czy na swoim miejscu. Sprawdź oba miejsca, zanim coś usuniesz.'
}
export const movedTitle = (r: Relocated, name: string): string => (r.original === 'bin' ? `Przeniesiono „${name}”` : TITLE[r.original])

export function movedWords(r: Relocated): string {
  if (r.original !== 'bin') return `${NOT_AWAY[r.original]} ${r.why ?? ''}`.trimEnd()
  const back = r.shared ? 'Miejsce po części plików nie wróci, bo mają jeszcze inne nazwy.' : 'Miejsce na starym dysku wróci dopiero po opróżnieniu kwarantanny.'
  return `Kopia jest zgodna z oryginałem: ${files(r.files)}, ${formatSize(r.bytes)}. Oryginał leży w kwarantannie. ${back}`
}

export function freedWords(f: CloudFreed): string {
  if (!f.freed) return f.already && !f.skipped ? 'Wszystko było już tylko w chmurze.' : 'Nic się nie zmieniło.'
  return `Tylko w chmurze zostanie: ${files(f.freed)}, teraz ${formatSize(f.bytes)} na dysku. Miejsce zwolni program chmury, zwykle w ciągu kilku minut. Liczby zmieni następny skan.`
}
