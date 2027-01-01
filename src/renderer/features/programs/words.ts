/** What the page „Programy” shows, in what order, and the sentences where a number is missing. */
import { counted, formatSize, UNKNOWN } from '@shared/format'
import { isGame, isOwn, type ProgramEntry, type ProgramRow, type QueueRow } from '@shared/programs'
import type { ProgramsTotal } from '@shared/todo'

export type ProgramFilter = 'nieuzywane' | 'nie-wiadomo' | 'gry' | 'wbudowane' | 'wszystkie'
export type ProgramSortKey = 'name' | 'source' | 'bytes' | 'used' | 'state'

export const SOURCE_LABEL: Record<ProgramEntry['source'], string> = {
  windows: 'Windows',
  store: 'Sklep Microsoft',
  steam: 'Steam',
  epic: 'Epic Games',
  gog: 'GOG',
  ubisoft: 'Ubisoft',
  ea: 'EA',
  riot: 'Riot Games',
  xbox: 'Xbox'
}

export const STATE_LABEL: Record<ProgramRow['state'], string> = { uzywany: 'używany', nieuzywany: 'nieużywany', 'nie-wiadomo': 'nie wiadomo', zostaw: 'zostawiony' }

export const ESSENTIAL_WORDS: Record<NonNullable<ProgramEntry['essential']>, string> = {
  sterownik: 'To sterownik: działa bez otwierania. Po odinstalowaniu jakieś urządzenie może przestać działać.',
  zabezpieczenia: 'To zabezpieczenie: działa bez otwierania. Po odinstalowaniu komputer będzie słabiej chroniony.',
  skladnik: 'To składnik, z którego korzystają inne programy. Po odinstalowaniu mogą przestać się uruchamiać.',
  'w-tle': 'Ten program działa w tle, bez otwierania.'
}

export const monthsWords = (n: number): string => counted(n, 'miesiąc', 'miesiące', 'miesięcy')
/** After „po”. */
export const afterMonths = (n: number): string => `${n}\u00a0${n === 1 ? 'miesiącu' : 'miesiącach'}`

/** „C:”; null = the folder is not known or lies on another computer. */
export const diskOf = (r: Pick<ProgramEntry, 'folder'>): string | null => /^[a-z]:/i.exec(r.folder ?? '')?.[0].toUpperCase() ?? null

export function filterPrograms(rows: readonly ProgramRow[], filter: ProgramFilter, query: string): ProgramRow[] {
  const q = query.trim().toLocaleLowerCase('pl')
  const state = filter === 'nieuzywane' ? 'nieuzywany' : filter === 'nie-wiadomo' ? 'nie-wiadomo' : null
  return rows.filter((r) => (!state || r.state === state) && (filter !== 'gry' || isGame(r)) && (filter !== 'wbudowane' || (r.builtIn && r.canUninstall)) && (!q || `${r.name}\n${r.publisher ?? ''}`.toLocaleLowerCase('pl').includes(q)))
}

const names = new Intl.Collator('pl', { numeric: true, sensitivity: 'base' })
const STATE_ORDER: Record<ProgramRow['state'], number> = { nieuzywany: 0, 'nie-wiadomo': 1, uzywany: 2, zostaw: 3 }

const value = (r: ProgramRow, key: Exclude<ProgramSortKey, 'name' | 'source'>): number | null => (key === 'bytes' ? r.bytes : key === 'used' ? (r.lastUsed?.at ?? null) : STATE_ORDER[r.state])

export function sortPrograms(rows: readonly ProgramRow[], sort: { key: ProgramSortKey; desc: boolean }): ProgramRow[] {
  const sign = sort.desc ? -1 : 1
  const { key } = sort
  return [...rows].sort((a, b) => {
    if (key === 'name') return sign * names.compare(a.name, b.name)
    if (key === 'source') return sign * names.compare(SOURCE_LABEL[a.source], SOURCE_LABEL[b.source]) || names.compare(a.name, b.name)
    const x = value(a, key)
    const y = value(b, key)
    // What is not known has no place in an order: it stays at the end both ways.
    if (x === null || y === null) return Number(x === null) - Number(y === null) || names.compare(a.name, b.name)
    return sign * (x - y) || names.compare(a.name, b.name)
  })
}

/** Why „Odinstaluj” cannot be pressed, null = it can. */
export const uninstallBlock = (row: ProgramRow, running: Pick<ProgramRow, 'name'> | null): string | null =>
  running ? `Trwa odinstalowanie programu „${running.name}”. Programy odinstalowuje się po jednym.` : row.canUninstall ? null : 'Ten program nie ma deinstalatora na liście Windowsa.'

/** Why it cannot be ticked for a queue, null = it can. */
export const tickBlock = (row: ProgramRow): string | null =>
  isOwn(row.id) ? 'RegulatedSpace odinstalujesz tylko osobno, przyciskiem „Odinstaluj…”. Jego deinstalator zamyka program, więc przerwałby kolejkę.' : uninstallBlock(row, null)

/** „okno programu Steam”, after what is said of it; only Steam surely opens one. */
export const libraryWindow = (source: ProgramEntry['source'] | undefined): string => (source && isGame({ source }) ? `programu ${SOURCE_LABEL[source]}` : 'biblioteki gier')

/** Its removal costs more than the program: chosen one by one, never with a range of others (D22). */
export const guarded = (r: Pick<ProgramRow, 'protected' | 'essential'>): boolean => !!r.protected || (r.essential !== null && r.essential !== 'w-tle')

/** „4,2 GB. Rozmiaru 1 z nich nie wiadomo.” */
export const totalWords = (t: ProgramsTotal): string => (t.bytes === null ? UNKNOWN : `${formatSize(t.bytes)}${t.unknown ? `. Rozmiaru ${t.unknown} z nich ${UNKNOWN}` : ''}`)

/** The profile of a browser among what stayed (D59). „Mogą”: Firefox has its cache in the second of two folders, without the passwords. */
export const BROWSER_WORDS = 'To dane przeglądarki. Mogą tu być zapisane hasła, historia i zakładki.'

/** Only folders called like the program are looked for, so nobody may promise all that stays, nor say that nothing did. */
export const SURE_FOLDERS = 'foldery, o których wiadomo, że zostały'
export const nothingFound = (several: boolean): string => `Nie znaleziono folderów, o których wiadomo, że zostały po ${several ? 'nich. Ich' : 'nim. Jego'} dane mogły zostać pod inną nazwą albo w folderze wydawcy.`

/** What became of a program of the queue. */
export function queueWords(r: QueueRow): { state: string; note: string | null; bad: boolean } {
  switch (r.state) {
    case 'odinstalowany':
      return { state: 'odinstalowany', note: r.error ?? null, bad: false }
    case 'zostal':
      return { state: 'nadal zainstalowany', note: r.error ?? 'Deinstalator został zamknięty, a program wciąż jest na liście Windowsa.', bad: false }
    case 'biblioteka':
      return { state: 'dokończ w bibliotece', note: `Dokończ w oknie ${libraryWindow(r.source)}. Gdy gra zniknie z listy, RegulatedSpace pokaże ${SURE_FOLDERS} po niej.`, bad: false }
    case 'blad':
      return { state: 'nie udało się', note: r.error ?? null, bad: true }
    case 'pominiety':
      return { state: 'pominięty', note: r.error ?? 'Kolejka została zatrzymana wcześniej, więc nic się z nim nie stało.', bad: false }
    default:
      return { state: 'czeka', note: null, bad: false }
  }
}

/** Why the size of a program is not known, null when it is. */
export function sizeWhy(r: ProgramRow): string | null {
  if (r.bytes !== null) return null
  if (!r.folder) return 'Windows nie podaje folderu tego programu.'
  return 'Żaden zapisany skan nie obejmuje tego folderu. Zeskanuj dysk na ekranie „Dysk”.'
}
