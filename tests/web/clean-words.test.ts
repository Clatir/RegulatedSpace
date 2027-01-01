import { describe, expect, it } from 'vitest'
import type { CleanDone, CleanPlace, CleanReady, CleanRow } from '@shared/clean'
import { ageWords, amountWords, chosenOf, closeWords, doneWords, goneWords, isEmpty, readyWords, runningWords, SHELVES, shelfOf, specialWords, takenOf, usedWords, whereWords, whyNot } from '@renderer/features/clean/words'

const GB = 1024 ** 3
const plain = (s: string | null): string | null => s && s.replace(/\u00a0/g, ' ')
const row = (o: Partial<CleanRow> = {}, category: Partial<CleanRow['category']> = {}): CleanRow => ({
  category: { id: 'a', name: 'A', group: 'bezpieczne', how: 'kwarantanna', undo: true, ...category } as CleanRow['category'],
  bytes: GB,
  files: 2,
  places: 1,
  held: { bytes: 0, files: 0, places: 0 },
  disks: ['C:'],
  partial: null,
  date: 'zmiana',
  special: 0,
  tooNew: 0,
  left: [],
  leftCount: 0,
  why: null,
  running: [],
  ...o
})
const done = (o: Partial<CleanDone> = {}): CleanDone => ({ id: 'a', moved: { files: 0, bytes: 0 }, removed: { files: 0, bytes: 0, places: 0 }, ids: [], refused: [], skipped: null, going: null, freed: null, shared: false, ...o })

describe('kategoria na liście', () => {
  it('ciasteczka i konta stoją osobno, także gdy ktoś da je do bezpiecznych', () => {
    expect(shelfOf(row({}, { sensitive: true }))).toBe('osobno')
    expect(shelfOf(row())).toBe('bezpieczne')
  })
  it('nieznana liczba to nie zero: nie jest pusta i ma powód, dla którego nie da się jej zaznaczyć', () => {
    const r = row({ bytes: null, places: 0, why: 'Skan nie odczytał tego miejsca.' })
    expect(isEmpty(r)).toBe(false)
    expect(whyNot(r)).toBe('Skan nie odczytał tego miejsca.')
    expect(whyNot(row({ bytes: null, why: null }))).toBe('Nie wiadomo, ile tu jest.')
  })
  it('składniki Windowsa da się zaznaczyć bez liczby, bo zna ją tylko Windows', () => {
    expect(whyNot(row({ bytes: null, places: 0 }, { how: 'component-cleanup' }))).toBeNull()
  })
  it('puste miejsce, z którego coś zostaje, nie jest ukrywane', () => {
    expect(isEmpty(row({ bytes: 0, places: 0 }))).toBe(true)
    expect(isEmpty(row({ bytes: 0, places: 0, leftCount: 1 }))).toBe(false)
    expect(isEmpty(row({ bytes: 0, places: 0, tooNew: 3 }))).toBe(false)
    // Empty folders take nothing and still are there to be cleaned.
    expect(isEmpty(row({ bytes: 0, places: 2 }))).toBe(false)
  })
  it('każdy otwarty program jest wymieniony raz, a nieznany stan też znaczy pominięcie', () => {
    const app = { pid: 1, born: '1', name: 'chrome', title: null, windows: 0, guarded: false }
    expect(runningWords(row({ running: [app, { ...app, pid: 2 }] }))).toBe('Otwarty jest program: Chrome. Dopóki działa, jego pliki zostaną pominięte.')
    expect(runningWords(row({ running: null }))).toContain('zostaną pominięte')
    expect(runningWords(row())).toBeNull()
  })
})

describe('zamykanie i braki', () => {
  const app = { pid: 1, born: '1', name: 'chrome', title: 'Gmail', windows: 5, guarded: false }
  it('przycisk mówi, ile okien zamknie, a nie tytuł jednego z nich', () => {
    expect(plain(closeWords(app))).toBe('Zamknij Chrome (5 okien)')
    expect(closeWords({ ...app, windows: 1 })).toBe('Zamknij Chrome')
    expect(closeWords({ ...app, name: 'EpicGamesLauncher', title: null, windows: 0 })).toBe('Zamknij Epic Games Launcher')
  })
  it('miejsce kategorii: jedna rzecz to jej ścieżka, wiele rzeczy w folderze to folder', () => {
    const at = (path: string, bytes: number) => ({ path, bytes }) as CleanPlace
    expect(whereWords([])).toBeNull()
    expect(whereWords([at('C:\\Windows\\MEMORY.DMP', 5)])).toEqual({ path: 'C:\\Windows\\MEMORY.DMP', more: null })
    expect(plain(whereWords([at('C:\\T\\a', 2), at('C:\\W\\duży', 3), at('C:\\t\\b', 2)])!.more)).toBe('2 rzeczy w tym folderze i jeszcze 1 miejsce')
    expect(whereWords([at('C:\\T\\a', 2), at('C:\\W\\duży', 3), at('C:\\t\\b', 2)])!.path).toBe('C:\\T')
  })
  it('brak źródła to nasz brak, a nie milczenie producenta', () => expect(SHELVES.map((s) => s.hint).join(' ')).not.toMatch(/nie pisze|nie ma na to źródła u producenta/))
  it('data ma nazwę tego, czym jest', () => {
    const p = { used: Date.UTC(2025, 2, 4, 12) } as CleanPlace
    expect(usedWords(p, 'otwarcie')).toMatch(/^otwarte .*2025/)
    expect(usedWords(p, 'zmiana')).toMatch(/^zmienione .*2025/)
    expect(usedWords({ ...p, used: null }, 'zmiana')).toBe('nie wiadomo')
    expect(ageWords('zmiana')).toMatch(/Nie wiadomo, kiedy te pliki były otwierane/)
  })
  it('to, co Windows usuwa na stałe, ma miejsce i liczbę plików, a Kosz także to, co gdzie indziej by zostało', () => {
    expect(plain(goneWords({ name: 'Poprzednia wersja Windowsa', where: ['C:\\Windows.old'], files: 2, bytes: 3 * 1024 ** 3 }))).toBe('Poprzednia wersja Windowsa (C:\\Windows.old): 2 pliki, 3,0 GB')
    expect(plain(goneWords({ name: 'Twój Kosz', where: ['C:\\$Recycle.Bin\\S-1', 'D:\\$Recycle.Bin\\S-1'], files: 1, bytes: 1024 ** 2 }))).toBe('Twój Kosz (C:\\$Recycle.Bin\\S-1, D:\\$Recycle.Bin\\S-1): 1 plik, 1,0 MB')
    expect(goneWords({ name: 'Zastąpione wersje', where: ['C:\\Windows\\WinSxS'], files: 0, bytes: null })).toBe('Zastąpione wersje (C:\\Windows\\WinSxS): ile plików, nie wiadomo')
    expect(plain(specialWords(2))).toBe('W Koszu są też 2 pozycje z kodem albo z plikami z chmury. Znikną razem z resztą.')
    expect(plain(specialWords(1))).toBe('W Koszu jest też 1 pozycja z kodem albo z plikami z chmury. Zniknie razem z resztą.')
    expect(plain(specialWords(5))).toBe('W Koszu jest też 5 pozycji z kodem albo z plikami z chmury. Zniknie razem z resztą.')
    expect(specialWords(0)).toBeNull()
  })
  it('pytanie mówi, dlaczego coś idzie tylko w części', () => {
    const ready = { skipped: null, waiting: null } as CleanReady
    expect(readyWords(ready)).toBeNull()
    expect(readyWords({ ...ready, waiting: 'otwarty jest program: Edge.' })).toBe('Część pominięta teraz: otwarty jest program: Edge.')
    expect(readyWords({ ...ready, skipped: 'Nie ma tu już nic.', waiting: 'x' })).toBe('Nie ma tu już nic.')
  })
})

describe('suma zaznaczonych', () => {
  const sumOf = (...rows: CleanRow[]) => chosenOf(takenOf(rows, new Set(rows.map((r) => r.category.id)), new Map()).taken)
  it('nie liczy tego, co trzyma otwarty albo niesprawdzony program, i mówi, co czeka', () => {
    const app = { pid: 1, born: '1', name: 'chrome', title: null, windows: 0, guarded: false }
    const all = { bytes: GB, files: 2, places: 1 }
    const open = row({ running: [app], held: all }, { id: 'c', name: 'Pamięć podręczna Chrome' })
    const unknown = row({ running: null, held: all }, { id: 'f', name: 'Firefox' })
    const part = row({ running: [app], bytes: 3 * GB, files: 6, places: 3, held: all }, { id: 's', name: 'Skrypty' })
    const store = row({ bytes: null, places: 1, held: { bytes: 5, files: 1, places: 1 }, running: [{ ...app, name: 'TiWorker' }] }, { id: 'w', name: 'Składniki', how: 'component-cleanup' })
    const { taken, waiting } = takenOf([open, unknown, part, store, row()], new Set(['c', 'f', 's', 'w', 'a']), new Map())
    expect(taken).toEqual([{ id: 's', how: 'kwarantanna', unknown: false, files: 4, bytes: 2 * GB }, { id: 'a', how: 'kwarantanna', unknown: false, files: 2, bytes: GB }])
    expect(waiting).toEqual(['Pamięć podręczna Chrome (otwarty jest program: Chrome)', 'Firefox (nie wiadomo, czy ten program jest otwarty)', 'Skrypty (otwarty jest program: Chrome)', 'Składniki (otwarty jest program: instalator aktualizacji Windowsa)'])
    expect(takenOf([open], new Set(['c']), new Map()).taken).toEqual([])
  })
  it('Pobrane liczą się tylko z tego, co zaznaczono pojedynczo', () => {
    const downloads = row({ bytes: 9 * GB, files: 90, places: 40 }, { id: 'downloads', pick: true })
    const place = (path: string, bytes: number): CleanPlace => ({ scanId: 's', node: 1, path, dir: false, bytes, files: 1, used: 1 })
    expect(takenOf([downloads], new Set(['downloads']), new Map()).taken).toEqual([])
    const picked = new Map([place('C:\\Users\\Test\\Downloads\\a', GB), place('C:\\Users\\Test\\Downloads\\b', GB)].map((p) => [p.path, p]))
    expect(takenOf([downloads], new Set(), picked).taken).toEqual([{ id: 'downloads', how: 'kwarantanna', unknown: false, files: 2, bytes: 2 * GB }])
  })
  it('oddziela to, co wróci, od tego, co Windows usuwa od razu', () => {
    const sum = sumOf(row(), row({ bytes: 2 * GB, files: 5 }, { id: 'b', how: 'recycle-bin' }))
    expect(sum).toEqual({ count: 2, back: { files: 2, bytes: GB }, gone: { files: 5, bytes: 2 * GB }, unknown: 0 })
    expect(plain(amountWords(sum))).toBe('3,0 GB')
  })
  it('nieznana część nie znika z sumy', () => {
    const unknown = row({ bytes: null }, { id: 'b', how: 'component-cleanup' })
    expect(plain(amountWords(sumOf(row(), unknown)))).toBe('1,0 GB i więcej')
    expect(amountWords(sumOf(unknown))).toBe('nie wiadomo ile')
  })
})

describe('wynik', () => {
  it('mówi, ile przeniesiono i ile zostało', () => {
    const refused = [{ path: 'C:\\Users\\Test\\a', code: 'uzywane', error: 'Plik jest otwarty.' }]
    expect(plain(doneWords(done({ moved: { files: 3, bytes: GB }, refused })))).toBe('Do kwarantanny: 3 pliki, 1,0 GB. Zostało na miejscu: 1 pozycja.')
    expect(plain(doneWords(done({ refused })))).toBe('Zostało na miejscu: 1 pozycja.')
  })
  it('puste foldery usunięte trwale to nie „nie wiadomo”', () => {
    expect(plain(doneWords(done({ removed: { files: 0, bytes: 0, places: 2 } })))).toBe('Usunięto trwale: 2 puste foldery. Miejsca od tego nie przybędzie.')
  })
  it('o tym, co leży w kwarantannie, nie mówi, że zostało na miejscu', () => {
    const refused = [{ path: 'C:\\Users\\Test\\a', id: 'q1', error: 'Leży w kwarantannie.' }, { path: 'C:\\Users\\Test\\b', code: 'uzywane', error: 'Plik jest otwarty.' }]
    expect(plain(doneWords(done({ ids: ['q1'], refused })))).toBe('W kwarantannie do sprawdzenia: 1 pozycja. Zostało na miejscu: 1 pozycja.')
    const lost = { path: 'C:\\Users\\Test\\c', code: 'nie-wiadomo', error: 'Pomocnik przestał odpowiadać.' }
    expect(plain(doneWords(done({ refused: [lost, refused[1]!] })))).toBe('Zostało na miejscu: 1 pozycja. Nie wiadomo, gdzie leży: 1 pozycja.')
    expect(plain(doneWords(done({ refused: [lost] })))).toBe('Nie wiadomo, gdzie leży: 1 pozycja.')
    expect(plain(doneWords(done({ ids: ['q1'], refused: refused.slice(0, 1) })))).toBe('W kwarantannie do sprawdzenia: 1 pozycja.')
  })
  it('narzędzie Windowsa ma tylko zmierzoną liczbę', () => {
    expect(doneWords(done())).toBe('Wyczyszczone. Ile miejsca wróciło, nie wiadomo.')
    expect(plain(doneWords(done({ freed: 2 * GB })))).toBe('Wyczyszczone. Wolnego miejsca jest więcej o 2,0 GB.')
    expect(doneWords(done({ skipped: 'Przerwano.' }))).toBe('Przerwano.')
    expect(plain(doneWords(done({ skipped: 'Windows nie usunął wszystkiego.', freed: GB })))).toBe('Windows nie usunął wszystkiego. Wolnego miejsca jest więcej o 1,0 GB.')
    expect(doneWords(done({ going: 'Windows nadal sprząta w tle.' }))).toBe('Windows nadal sprząta w tle.')
  })
  it('same puste foldery leżą w kwarantannie, a nie znikły bez śladu', () => {
    expect(plain(doneWords(done({ ids: ['q1', 'q2'] })))).toBe('Do kwarantanny: 2 puste foldery. Miejsca od tego nie przybędzie.')
    const changed = [{ path: 'C:\\Users\\Test\\a', id: 'q1', code: 'zmienione', error: 'Zmienił się.' }]
    expect(plain(doneWords(done({ ids: ['q1'], refused: changed })))).toBe('W kwarantannie do sprawdzenia: 1 pozycja.')
  })
})
