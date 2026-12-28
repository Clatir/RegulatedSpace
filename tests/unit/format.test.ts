import { describe, expect, it } from 'vitest'
import { counted, formatDate, formatDateTime, formatDuration, formatExactBytes, formatNumber, formatPercent, formatSize, formatSizeChange, plural, shortPath, UNKNOWN } from '@shared/format'

/** The groups of digits and the unit are held together by a no-break space; the tests read them as plain spaces. */
const plain = (s: string): string => s.replace(/\u00a0/g, ' ')

const KB = 1024
const MB = 1024 ** 2
const GB = 1024 ** 3
const TB = 1024 ** 4

describe('rozmiary (1 KB = 1024 B)', () => {
  it.each([
    [0, '0 B'],
    [-0, '0 B'],
    [1, '1 B'],
    [1023, '1 023 B'],
    [1024, '1,0 KB'],
    [1536, '1,5 KB'],
    [99.94 * KB, '99,9 KB'],
    [99.95 * KB, '100 KB'],
    [812 * MB, '812 MB'],
    [999.95 * MB, '1 000 MB'],
    [1023.49 * MB, '1 023 MB'],
    [1023.5 * MB, '1,0 GB'],
    [4.2 * GB, '4,2 GB'],
    [1.5 * TB, '1,5 TB'],
    [2048 * TB, '2 048 TB'],
    [-4.2 * GB, '−4,2 GB'],
    [-1, '−1 B']
  ])('%d → %s', (bytes, text) => expect(plain(formatSize(bytes))).toBe(text))

  it('brak danych to „nie wiadomo”', () => {
    expect(formatSize(Number.NaN)).toBe(UNKNOWN)
    expect(formatSize(null)).toBe(UNKNOWN)
    expect(formatSize(undefined)).toBe(UNKNOWN)
    expect(formatExactBytes(null)).toBe(UNKNOWN)
  })

  it('zmiana ma znak także w górę', () => {
    expect(plain(formatSizeChange(3 * GB))).toBe('+3,0 GB')
    expect(plain(formatSizeChange(-3 * GB))).toBe('−3,0 GB')
    expect(plain(formatSizeChange(0))).toBe('0 B')
  })

  it('pełna liczba bajtów do dymku', () => {
    expect(plain(formatExactBytes(1))).toBe('1 bajt')
    expect(plain(formatExactBytes(3))).toBe('3 bajty')
    expect(plain(formatExactBytes(4510000000))).toBe('4 510 000 000 bajtów')
    expect(plain(formatExactBytes(-2048))).toBe('−2 048 bajtów')
  })

  it('liczba i jednostka nie rozdzielają się przy łamaniu wiersza', () => {
    expect(formatSize(4.2 * GB)).toBe('4,2\u00a0GB')
    expect(formatNumber(1234567)).toBe('1\u00a0234\u00a0567')
  })
})

describe('polska odmiana', () => {
  const pliki = (n: number) => plural(n, 'plik', 'pliki', 'plików')
  it.each([
    [0, 'plików'],
    [1, 'plik'],
    [2, 'pliki'],
    [4, 'pliki'],
    [5, 'plików'],
    [11, 'plików'],
    [12, 'plików'],
    [14, 'plików'],
    [21, 'plików'],
    [22, 'pliki'],
    [101, 'plików'],
    [102, 'pliki'],
    [112, 'plików'],
    [1000002, 'pliki']
  ])('%d %s', (n, word) => expect(pliki(n)).toBe(word))

  it('liczba ze słowem', () => {
    expect(plain(counted(12345, 'folder', 'foldery', 'folderów'))).toBe('12 345 folderów')
    expect(plain(counted(1, 'folder', 'foldery', 'folderów'))).toBe('1 folder')
  })
})

describe('procent', () => {
  it.each([
    [0, 100, '0%'],
    [1, 3, '33%'],
    [34, 1000, '3,4%'],
    [1, 10000, 'poniżej 0,1%'],
    [1, 1000, '0,1%'],
    [9999, 10000, '99,9%'],
    [100, 100, '100%'],
    [-1, 100, '−1,0%']
  ])('%d z %d → %s', (part, whole, text) => expect(plain(formatPercent(part, whole))).toBe(text))

  it('bez całości nie wiadomo', () => expect(formatPercent(1, 0)).toBe(UNKNOWN))
})

describe('daty i czas', () => {
  const at = new Date(2026, 0, 5, 7, 3).getTime()
  it('data i godzina w czasie komputera', () => {
    expect(formatDate(at)).toBe('05.01.2026')
    expect(plain(formatDateTime(at))).toBe('05.01.2026, 07:03')
  })
  it('0 to „nie wiadomo”', () => {
    expect(formatDate(0)).toBe(UNKNOWN)
    expect(formatDateTime(0)).toBe(UNKNOWN)
  })
  it.each([
    [0, '0 s'],
    [59_400, '59 s'],
    [60_000, '1 min'],
    [192_000, '3 min 12 s'],
    [3_600_000, '1 godz.'],
    [3_780_000, '1 godz. 3 min']
  ])('%d ms → %s', (ms, text) => expect(plain(formatDuration(ms))).toBe(text))
})

describe('shortPath', () => {
  it('zostawia początek i koniec, a krótkiej ścieżki nie rusza', () => {
    expect(shortPath('C:\\Users\\Test')).toBe('C:\\Users\\Test')
    const long = `C:\\${'a'.repeat(32_000)}\\plik.txt`
    const cut = shortPath(long)
    expect(cut.length).toBeLessThanOrEqual(400)
    expect(cut).toMatch(/^C:\\a+ … a+\\plik\.txt$/)
  })
  it('nie przecina znaku zapisanego dwiema jednostkami', () => {
    for (const lead of ['', 'x']) expect(() => encodeURIComponent(shortPath(lead + '😀'.repeat(500)))).not.toThrow()
  })
})
