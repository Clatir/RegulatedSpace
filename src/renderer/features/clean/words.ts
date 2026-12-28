/** What „Czyszczenie” says about a category; kept apart from the screen, so that it can be tested as text. */
import type { CleanDone, CleanLeft, CleanRow, RunningApp } from '@shared/clean'
import type { BinTotals } from '@shared/bin'
import { counted, formatSize } from '@shared/format'

export type Shelf = 'bezpieczne' | 'do-przejrzenia' | 'osobno'
export const SHELVES: { id: Shelf; name: string; hint: string }[] = [
  { id: 'bezpieczne', name: 'Bezpieczne', hint: 'Producent Windowsa albo programu sam pisze, że można to usunąć.' },
  { id: 'do-przejrzenia', name: 'Do przejrzenia', hint: 'Usunięcie ma skutek, który zauważysz, albo nie ma na to źródła u producenta. Przeczytaj opis, zanim zaznaczysz.' },
  { id: 'osobno', name: 'Ciasteczka, historia i zalogowane konta', hint: 'Te dane też są Twoje, więc zaznaczasz je osobno.' }
]
export const shelfOf = (r: CleanRow): Shelf => (r.category.sensitive ? 'osobno' : r.category.group)

/** Nothing to take and nothing to say about it. */
export const isEmpty = (r: CleanRow): boolean => r.bytes === 0 && r.leftCount === 0 && r.tooNew === 0
/** Null = it can be ticked. */
export function whyNot(r: CleanRow): string | null {
  if (r.category.how === 'component-cleanup') return null
  if (r.bytes === null) return r.why ?? 'Nie wiadomo, ile tu jest.'
  return r.places === 0 ? 'Nie ma tu teraz nic do wyczyszczenia.' : null
}

const appNames = (apps: readonly RunningApp[]): string => [...new Set(apps.map((a) => a.name))].join(', ')
export function runningWords(r: CleanRow): string | null {
  if (r.running === null) return 'Nie wiadomo, czy ten program jest otwarty, więc jego pliki zostaną pominięte.'
  return r.running.length ? `Otwarty jest program: ${appNames(r.running)}. Dopóki działa, jego pliki zostaną pominięte.` : null
}

const LEFT: Record<CleanLeft['why'], string> = {
  'nie ruszać': 'oznaczone „nie ruszać”',
  chmura: 'plik z chmury',
  kod: 'repozytorium z kodem',
  nieodczytane: 'nie udało się odczytać całości',
  dowiązanie: 'dowiązanie do innego miejsca'
}
export const leftWords = (l: CleanLeft): string => LEFT[l.why]

export interface Chosen {
  count: number
  /** What goes to the quarantine and can be put back. */
  back: BinTotals
  /** What Windows removes for good. */
  gone: BinTotals
  /** Categories whose number only Windows knows. */
  unknown: number
}
export function chosenOf(rows: readonly CleanRow[]): Chosen {
  const out: Chosen = { count: rows.length, back: { files: 0, bytes: 0 }, gone: { files: 0, bytes: 0 }, unknown: 0 }
  for (const r of rows) {
    if (r.bytes === null) {
      out.unknown++
      continue
    }
    const to = r.category.how === 'kwarantanna' ? out.back : out.gone
    to.bytes += r.bytes
    to.files += r.files
  }
  return out
}
/** „1,2 GB”, „1,2 GB i jeszcze nie wiadomo ile”, or that alone. */
export function amountWords(c: Chosen): string {
  const bytes = c.back.bytes + c.gone.bytes
  if (!c.unknown) return formatSize(bytes)
  return bytes ? `${formatSize(bytes)} i więcej` : 'nie wiadomo ile'
}

const files = (n: number): string => counted(n, 'plik', 'pliki', 'plików')

export function doneWords(d: CleanDone): string {
  if (d.skipped && !d.moved.files) return d.skipped
  const moved = d.moved.files ? `Do kwarantanny: ${files(d.moved.files)}, ${formatSize(d.moved.bytes)}.` : ''
  // A tool of Windows says nothing itself: the number is the free space before and after.
  const tool = !d.moved.files && !d.refused.length ? (d.freed === null ? 'Wyczyszczone. Ile miejsca wróciło, nie wiadomo.' : `Wyczyszczone. Wolnego miejsca jest więcej o ${formatSize(d.freed)}.`) : ''
  const stayed = d.refused.length ? `Zostało na miejscu: ${counted(d.refused.length, 'pozycja', 'pozycje', 'pozycji')}.` : ''
  return [moved || tool, stayed, d.skipped].filter(Boolean).join(' ')
}
