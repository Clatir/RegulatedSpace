/** What „Czyszczenie” says about a category; kept apart from the screen, so that it can be tested as text. */
import { whereOf, type CleanDone, type CleanLeft, type CleanPlace, type CleanReady, type CleanRow, type CleanWhere, type RunningApp } from '@shared/clean'
import type { BinTotals } from '@shared/bin'
import { programName } from '@shared/catalog'
import type { CleanCategory } from '@shared/catalog/types'
import { counted, formatDate, formatSize, plural } from '@shared/format'
import type { PutResult } from '@shared/quarantine'
import { goneWord, UNSURE } from '../quarantine/words'

export type Shelf = 'bezpieczne' | 'do-przejrzenia' | 'osobno'
export const SHELVES: { id: Shelf; name: string; hint: string }[] = [
  { id: 'bezpieczne', name: 'Bezpieczne', hint: 'Producent Windowsa albo programu sam pisze, że można to usunąć.' },
  { id: 'do-przejrzenia', name: 'Do przejrzenia', hint: 'Usunięcie ma skutek, który zauważysz, albo nie mamy na to źródła producenta. Przeczytaj opis, zanim zaznaczysz.' },
  { id: 'osobno', name: 'Ciasteczka, historia i zalogowane konta', hint: 'Te dane też są Twoje, więc zaznaczasz je osobno.' }
]
export const shelfOf = (r: CleanRow): Shelf => (r.category.sensitive ? 'osobno' : r.category.group)

/** What the cleaning leaves alone (D33, D37, spec 9), each with why. */
export const UNTOUCHED: { what: string; why: string }[] = [
  { what: 'Repozytoria i foldery z kodem', why: 'To Twoje projekty, więc program nigdy ich nie proponuje.' },
  { what: 'Pliki z chmury', why: 'Mogą być wśród nich dane Twoich aplikacji, więc program nigdy ich nie proponuje.' },
  { what: 'To, co oznaczysz „nie ruszać” na ekranie „Dysk”', why: 'O tych miejscach decydujesz Ty, więc czyszczenie je omija.' },
  { what: 'Pamięci podręczne narzędzi programisty', why: 'Widać je tylko w skanie, czyszczenie ich nie proponuje.' },
  { what: 'Folder WinSxS w folderze Windowsa', why: 'Jego plików nie wolno usuwać ręcznie, więc sprząta go tylko Windows swoim narzędziem.' },
  { what: 'Folder Prefetch w folderze Windowsa', why: 'Pomaga w starcie programów i mówi, kiedy były ostatnio używane.' }
]

export interface Where {
  path: string
  /** „623 rzeczy w tym folderze i jeszcze 3 miejsca”; null = the path alone says it all. */
  more: string | null
}
/** The place that takes the most, the same as the first one in the question before the cleaning, and how many more there are. */
export function whereWords(places: readonly CleanPlace[]): Where | null {
  const [first, ...rest] = whereOf(places)
  if (!first) return null
  return { path: first.path, more: [insideWords(first), rest.length && `i jeszcze ${counted(rest.length, 'miejsce', 'miejsca', 'miejsc')}`].filter(Boolean).join(' ') || null }
}
/** Null = the path is the thing itself. */
export const insideWords = (w: CleanWhere): string | null => (w.places > 1 ? `${counted(w.places, 'rzecz', 'rzeczy', 'rzeczy')} w tym folderze` : null)

/** Nothing to take and nothing to say about it. */
export const isEmpty = (r: CleanRow): boolean => r.bytes === 0 && r.places === 0 && r.leftCount === 0 && r.tooNew === 0
/** Null = it can be ticked. */
export function whyNot(r: CleanRow): string | null {
  if (r.category.how === 'component-cleanup') return null
  if (r.bytes === null) return r.why ?? 'Nie wiadomo, ile tu jest.'
  return r.places === 0 ? 'Nie ma tu teraz nic do wyczyszczenia.' : null
}

const appNames = (apps: readonly RunningApp[]): string => [...new Set(apps.map((a) => programName(a.name)))].join(', ')
const heldWords = (r: CleanRow): string | null => (r.running === null ? 'nie wiadomo, czy ten program jest otwarty' : r.running.length ? `otwarty jest program: ${appNames(r.running)}` : null)
export function runningWords(r: CleanRow): string | null {
  if (r.running === null) return 'Nie wiadomo, czy ten program jest otwarty, więc jego pliki zostaną pominięte.'
  return r.running.length ? `Otwarty jest program: ${appNames(r.running)}. Dopóki działa, jego pliki zostaną pominięte.` : null
}
/** The request goes to every window of the program, so the button does not name one of them. */
export const closeWords = (a: RunningApp): string => `Zamknij ${programName(a.name)}${a.windows > 1 ? ` (${counted(a.windows, 'okno', 'okna', 'okien')})` : ''}`

const LEFT: Record<CleanLeft['why'], string> = {
  'nie ruszać': 'oznaczone „nie ruszać”',
  chmura: 'plik z chmury',
  przenoszenie: 'kopia z niedokończonego przenoszenia na inny dysk',
  kwarantanna: 'jest tam kwarantanna tego programu',
  kod: 'folder z kodem',
  nieodczytane: 'nie udało się odczytać całości',
  dowiązanie: 'dowiązanie do innego miejsca'
}
export const leftWords = (l: CleanLeft): string => LEFT[l.why]

export const usedWords = (p: CleanPlace, date: CleanRow['date']): string => (p.used === null ? 'nie wiadomo' : `${date === 'otwarcie' ? 'otwarte' : 'zmienione'} ${formatDate(p.used)}`)
export const ageWords = (date: CleanRow['date']): string =>
  date === 'otwarcie' ? 'Wiek liczy się od ostatniego otwarcia, a gdy zmiana była później, od niej.' : 'Nie wiadomo, kiedy te pliki były otwierane, więc wiek liczy się od ostatniej zmiany.'

/** One category, or the ticked things of it, as it is to be taken. */
export interface Taken extends BinTotals {
  id: string
  how: CleanCategory['how']
  /** Only Windows knows how much this is. */
  unknown: boolean
}

/** The ticked categories without what an open program holds, and a sentence for each part that waits. */
export function takenOf(rows: readonly CleanRow[], ticked: ReadonlySet<string>, picked: ReadonlyMap<string, CleanPlace>): { taken: Taken[]; waiting: string[] } {
  const taken: Taken[] = []
  const waiting: string[] = []
  for (const r of rows) {
    const { id, how, name, pick } = r.category
    if (pick) {
      if (picked.size) taken.push({ id, how, unknown: false, ...sumOf([...picked.values()]) })
      continue
    }
    if (!ticked.has(id) || whyNot(r)) continue
    const held = heldWords(r)
    if (held) waiting.push(`${name} (${held})`)
    if (held && r.places - r.held.places <= 0) continue
    taken.push({ id, how, unknown: r.bytes === null, files: r.files - r.held.files, bytes: r.bytes === null ? 0 : r.bytes - r.held.bytes })
  }
  return { taken, waiting }
}
const sumOf = (all: readonly BinTotals[]): BinTotals => all.reduce<BinTotals>((a, b) => ({ files: a.files + b.files, bytes: a.bytes + b.bytes }), { files: 0, bytes: 0 })

export interface Chosen {
  count: number
  /** What goes to the quarantine and can be put back. */
  back: BinTotals
  /** What Windows removes for good. */
  gone: BinTotals
  /** Categories whose number only Windows knows. */
  unknown: number
}
export const chosenOf = (all: readonly Taken[]): Chosen => ({
  count: all.length,
  back: sumOf(all.filter((t) => t.how === 'kwarantanna')),
  gone: sumOf(all.filter((t) => t.how !== 'kwarantanna')),
  unknown: all.filter((t) => t.unknown).length
})
/** „1,2 GB”, „1,2 GB i jeszcze nie wiadomo ile”, or that alone. */
export function amountWords(c: Chosen): string {
  const bytes = c.back.bytes + c.gone.bytes
  if (!c.unknown) return formatSize(bytes)
  return bytes ? `${formatSize(bytes)} i więcej` : 'nie wiadomo ile'
}

const files = (n: number): string => counted(n, 'plik', 'pliki', 'plików')
const things = (n: number): string => counted(n, 'pozycja', 'pozycje', 'pozycji')

/** What was thrown away already goes with the bin, also when elsewhere it would stay. */
export const specialWords = (n: number): string | null => (n ? `W Koszu ${plural(n, 'jest', 'są', 'jest')} też ${things(n)} z kodem albo z plikami z chmury. ${plural(n, 'Zniknie', 'Znikną', 'Zniknie')} razem z resztą.` : null)
/** What Windows removes for good: from where, how many files and how much. */
export const goneWords = (r: { name: string; where: readonly string[]; files: number; bytes: number | null }): string =>
  `${r.name}${r.where.length ? ` (${r.where.join(', ')})` : ''}: ${r.bytes === null ? 'ile plików, nie wiadomo' : `${files(r.files)}, ${formatSize(r.bytes)}`}`
/** Why a category in the question goes only in part or not at all. */
export const readyWords = (r: CleanReady): string | null => r.skipped ?? (r.waiting ? `Część pominięta teraz: ${r.waiting}` : null)

/** Not everything with a word of its own stayed where it was: some of it lies in the quarantine. */
export const apart = (all: readonly PutResult[]): [PutResult[], PutResult[]] => [all.filter((r) => r.id), all.filter((r) => !r.id)]

export function doneWords(d: CleanDone): string {
  const [lying, rest] = apart(d.refused)
  const left = rest.filter((r) => r.code !== UNSURE)
  const lost = rest.length - left.length
  const won = d.freed ? `Wolnego miejsca jest więcej o ${formatSize(d.freed)}.` : null
  const moved = d.removed.files ? `${goneWord(d.removed.note)}: ${files(d.removed.files)}, ${formatSize(d.removed.bytes)}.` : d.moved.files ? `Do kwarantanny: ${files(d.moved.files)}, ${formatSize(d.moved.bytes)}.` : null
  const stayed = left.length ? `Zostało na miejscu: ${counted(left.length, 'pozycja', 'pozycje', 'pozycji')}.` : null
  const unsure = lost ? `Nie wiadomo, gdzie leży: ${counted(lost, 'pozycja', 'pozycje', 'pozycji')}.` : null
  const check = lying.length ? `W kwarantannie do sprawdzenia: ${counted(lying.length, 'pozycja', 'pozycje', 'pozycji')}.` : null
  const own = d.going || d.skipped
  // Empty folders are things too, and they lie in the quarantine.
  const folders = moved ? 0 : d.removed.places || d.ids.length - lying.length
  const empty = folders ? `${d.removed.places ? goneWord(d.removed.note) : 'Do kwarantanny'}: ${counted(folders, 'pusty folder', 'puste foldery', 'pustych folderów')}. Miejsca od tego nie przybędzie.` : null
  // A tool of Windows says nothing itself: the number is the free space before and after.
  const tool = own || moved || empty || stayed || unsure || check ? null : d.freed === null ? 'Wyczyszczone. Ile miejsca wróciło, nie wiadomo.' : `Wyczyszczone. Wolnego miejsca jest więcej o ${formatSize(d.freed)}.`
  return [moved ?? empty ?? tool, check, stayed, unsure, own, own ? won : null].filter(Boolean).join(' ')
}
