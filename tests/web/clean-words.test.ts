import { describe, expect, it } from 'vitest'
import type { CleanDone, CleanRow } from '@shared/clean'
import { amountWords, chosenOf, doneWords, isEmpty, runningWords, shelfOf, whyNot } from '@renderer/features/clean/words'

const GB = 1024 ** 3
const plain = (s: string | null): string | null => s && s.replace(/\u00a0/g, ' ')
const row = (o: Partial<CleanRow> = {}, category: Partial<CleanRow['category']> = {}): CleanRow => ({
  category: { id: 'a', name: 'A', group: 'bezpieczne', how: 'kwarantanna', undo: true, ...category } as CleanRow['category'],
  bytes: GB,
  files: 2,
  places: 1,
  tooNew: 0,
  left: [],
  leftCount: 0,
  why: null,
  running: [],
  ...o
})
const done = (o: Partial<CleanDone> = {}): CleanDone => ({ id: 'a', moved: { files: 0, bytes: 0 }, ids: [], refused: [], skipped: null, freed: null, ...o })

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
  })
  it('każdy otwarty program jest wymieniony raz, a nieznany stan też znaczy pominięcie', () => {
    const app = { pid: 1, born: '1', name: 'chrome', title: null, windows: 0, guarded: false }
    expect(runningWords(row({ running: [app, { ...app, pid: 2 }] }))).toBe('Otwarty jest program: chrome. Dopóki działa, jego pliki zostaną pominięte.')
    expect(runningWords(row({ running: null }))).toContain('zostaną pominięte')
    expect(runningWords(row())).toBeNull()
  })
})

describe('suma zaznaczonych', () => {
  it('oddziela to, co wróci, od tego, co Windows usuwa od razu', () => {
    const sum = chosenOf([row(), row({ bytes: 2 * GB, files: 5 }, { how: 'recycle-bin' })])
    expect(sum).toEqual({ count: 2, back: { files: 2, bytes: GB }, gone: { files: 5, bytes: 2 * GB }, unknown: 0 })
    expect(plain(amountWords(sum))).toBe('3,0 GB')
  })
  it('nieznana część nie znika z sumy', () => {
    const unknown = row({ bytes: null }, { how: 'component-cleanup' })
    expect(plain(amountWords(chosenOf([row(), unknown])))).toBe('1,0 GB i więcej')
    expect(amountWords(chosenOf([unknown]))).toBe('nie wiadomo ile')
  })
})

describe('wynik', () => {
  it('mówi, ile przeniesiono i ile zostało', () => {
    const refused = [{ path: 'C:\\Users\\Test\\a', code: 'uzywane', error: 'Plik jest otwarty.' }]
    expect(plain(doneWords(done({ moved: { files: 3, bytes: GB }, refused })))).toBe('Do kwarantanny: 3 pliki, 1,0 GB. Zostało na miejscu: 1 pozycja.')
    expect(plain(doneWords(done({ refused })))).toBe('Zostało na miejscu: 1 pozycja.')
  })
  it('narzędzie Windowsa ma tylko zmierzoną liczbę', () => {
    expect(doneWords(done())).toBe('Wyczyszczone. Ile miejsca wróciło, nie wiadomo.')
    expect(plain(doneWords(done({ freed: 2 * GB })))).toBe('Wyczyszczone. Wolnego miejsca jest więcej o 2,0 GB.')
    expect(doneWords(done({ skipped: 'Przerwano.' }))).toBe('Przerwano.')
  })
})
