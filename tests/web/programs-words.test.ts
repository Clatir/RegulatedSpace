/** The table of „Programy”: what is shown, in what order, and what is said where a number is missing. */
import { describe, expect, it } from 'vitest'
import type { ProgramRow } from '@shared/programs'
import { afterMonths, diskOf, filterPrograms, monthsWords, sizeWhy, sortPrograms } from '../../src/renderer/features/programs/words'

const row = (name: string, o: Partial<ProgramRow> = {}): ProgramRow => ({
  id: name,
  name,
  publisher: null,
  version: null,
  source: 'windows',
  installedAt: null,
  folder: `C:\\${name}`,
  executables: [],
  claimedBytes: null,
  canUninstall: true,
  builtIn: false,
  essential: null,
  lastUsed: null,
  state: 'nie-wiadomo',
  why: null,
  bytes: null,
  scan: null,
  keepReason: null,
  ...o
})

const rows = [
  row('Żaba', { publisher: 'Studio Łąka', bytes: 5, state: 'nieuzywany', lastUsed: { at: 100, source: 'prefetch' } }),
  row('Edytor', { publisher: 'Przykład', bytes: 9, state: 'uzywany', lastUsed: { at: 900, source: 'userassist' } }),
  row('Zegar'),
  row('Gra', { bytes: 7, state: 'zostaw', keepReason: 'raz w roku', lastUsed: { at: 50, source: 'launcher' } })
]
const names = (r: ProgramRow[]) => r.map((x) => x.name)

describe('filterPrograms', () => {
  it('keeps the unused, the unknown or all', () => {
    expect(names(filterPrograms(rows, 'nieuzywane', ''))).toEqual(['Żaba'])
    expect(names(filterPrograms(rows, 'nie-wiadomo', ''))).toEqual(['Zegar'])
    expect(filterPrograms(rows, 'wszystkie', '')).toHaveLength(4)
  })
  it('„Gry” are those from a library of games, unused or not', () => {
    const games = [...rows, row('Szlak', { source: 'steam', state: 'nieuzywany' }), row('Turniej', { source: 'xbox' }), row('Wiadomości', { source: 'store' })]
    expect(names(filterPrograms(games, 'gry', ''))).toEqual(['Szlak', 'Turniej'])
  })
  it('„Wbudowane” are those that come with Windows and can be uninstalled from here', () => {
    const apps = [...rows, row('Wiadomości', { source: 'store', builtIn: true }), row('Pogoda', { source: 'store', builtIn: true, canUninstall: false }), row('Notatki', { source: 'store' })]
    expect(names(filterPrograms(apps, 'wbudowane', ''))).toEqual(['Wiadomości'])
    expect(filterPrograms(rows, 'wbudowane', '')).toEqual([])
  })
  it('names the disk only when the folder says it', () => {
    expect([{ folder: 'd:\\Gry\\X' }, { folder: '\\\\serwer\\x' }, { folder: null }].map(diskOf)).toEqual(['D:', null, null])
  })
  it('searches the name and the publisher, whatever the letter case', () => {
    expect(names(filterPrograms(rows, 'wszystkie', 'ŁĄKA'))).toEqual(['Żaba'])
    expect(names(filterPrograms(rows, 'wszystkie', ' edy '))).toEqual(['Edytor'])
  })
})

describe('sortPrograms', () => {
  it('puts what is not known at the end, whichever way the order goes', () => {
    expect(names(sortPrograms(rows, { key: 'bytes', desc: true }))).toEqual(['Edytor', 'Gra', 'Żaba', 'Zegar'])
    expect(names(sortPrograms(rows, { key: 'bytes', desc: false }))).toEqual(['Żaba', 'Gra', 'Edytor', 'Zegar'])
    expect(names(sortPrograms(rows, { key: 'used', desc: false }))).toEqual(['Gra', 'Żaba', 'Edytor', 'Zegar'])
  })
  it('sorts names as Polish does', () => expect(names(sortPrograms(rows, { key: 'name', desc: false }))).toEqual(['Edytor', 'Gra', 'Zegar', 'Żaba']))
})

describe('the words', () => {
  it('says why there is no size', () => {
    expect(sizeWhy(row('a', { folder: null }))).toBe('Windows nie podaje folderu tego programu.')
    expect(sizeWhy(row('a'))).toBe('Żaden zapisany skan nie obejmuje tego folderu. Zeskanuj dysk na ekranie „Dysk”.')
    expect(sizeWhy(row('a', { bytes: 1 }))).toBeNull()
  })
  it('counts months', () => {
    expect([1, 2, 6].map(afterMonths)).toEqual(['1\u00a0miesiącu', '2\u00a0miesiącach', '6\u00a0miesiącach'])
    expect([1, 2, 5, 22].map(monthsWords)).toEqual(['1\u00a0miesiąc', '2\u00a0miesiące', '5\u00a0miesięcy', '22\u00a0miesiące'])
  })
})
