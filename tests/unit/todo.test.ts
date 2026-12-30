import { describe, expect, it } from 'vitest'
import type { NodeRow, ScanOverview, VolumeInfo } from '@shared/api'
import type { ProgramRow, ProgramsList } from '@shared/programs'
import type { QuarantineItem } from '@shared/quarantine'
import type { CleanRow } from '@shared/clean'
import { categoryOf } from '@shared/catalog'
import { binTodos, cleanTodos, oldTodos, programTodos, scanTodos, scanWords, sortTodos, steady, unusedTotal } from '@shared/todo'
import { WORTH } from '@scan/places'

const GB = 1024 ** 3
const DAY = 24 * 60 * 60_000
const volume = (o: Partial<VolumeInfo> = {}): VolumeInfo => ({ letter: 'C', path: 'C:\\', label: '', fs: 'NTFS', serial: 'c', clusterBytes: 4096, totalBytes: 500 * GB, usedBytes: 300 * GB, freeBytes: 200 * GB, kind: 'internal', system: true, method: 'mft', drives: [0], ...o })
const place = (name: string, alloc: number, keep = false): NodeRow => ({ id: 5, name, path: `C:\\${name}`, dir: true, alloc, size: alloc, files: 1, mtime: 0, atime: 0, flags: 1, kind: 'system', otherNames: 0, note: 'Opis.', keep, inBin: false, gone: false })
const scan = (o: Partial<ScanOverview> = {}): ScanOverview => ({
  id: 's1',
  volume: volume(),
  startedAt: 0,
  finishedAt: 100 * DAY,
  files: 1,
  folders: 1,
  balance: { usedByWindows: 1, files: 1, accounts: 0, unexplained: 0, changedDuring: 0, complete: true, reasons: [] },
  special: [],
  skipped: [],
  lastAccessOn: null,
  held: [],
  places: [],
  ...o
})
const todo = (v: VolumeInfo[], s: ScanOverview[], now = 100 * DAY) => scanTodos({ volumes: v, scans: s, overviews: s, now })

describe('scanTodos', () => {
  it('asks for a first scan, with what Windows says is used', () => {
    expect(todo([volume()], [])).toMatchObject([{ title: 'Zeskanuj dysk C:', bytes: 300 * GB, page: 'disk', open: { volume: 'C:\\' } }])
  })
  it('has nothing to say about a scanned disk in order', () => expect(todo([volume()], [scan()])).toEqual([]))
  it('asks for a scan of a network disk like of any other', () => {
    const net = volume({ kind: 'network', letter: 'Z', path: 'Z:\\', serial: '', system: false, method: 'walk', drives: [] })
    expect(todo([net], [])).toMatchObject([{ id: 'skan-z:\\', title: 'Zeskanuj dysk Z:', open: { volume: 'Z:\\' } }])
    expect(todo([net], [scan({ volume: net })])).toEqual([])
    expect(todo([net], [scan({ volume: net })], 120 * DAY)).toMatchObject([{ title: 'Zeskanuj dysk Z: ponownie' }])
  })
  it('leaves out a share of this computer and a second letter of one share: their things are on another disk already', () => {
    const net = (letter: string, share: string, own = false) => volume({ kind: 'network', letter, path: `${letter}:\\`, serial: '', system: false, method: 'walk', drives: [], freeBytes: GB, share, own })
    const full = (v: VolumeInfo) => scan({ id: v.letter!, volume: v, places: [place('Kopie', 20 * GB)] })
    const own = net('Z', '\\\\komputer\\dane', true)
    expect(todo([own], [])).toEqual([])
    expect(todo([own], [full(own)], 121 * DAY)).toEqual([])
    const [y, z] = [net('Y', '\\\\serwer\\dane'), net('Z', '\\\\serwer\\dane')]
    expect(todo([y, z], [full(y), full(z)]).map((r) => r.id)).toEqual(['malo-y:\\', 'miejsce-C:\\Kopie'])
    // Until one of them is scanned both can be.
    expect(todo([y, z], [])).toHaveLength(2)
    // The one with the newer scan speaks for both.
    expect(todo([y, z], [{ ...full(y), finishedAt: 90 * DAY }, full(z)]).map((r) => r.id)).toEqual(['malo-z:\\', 'miejsce-C:\\Kopie'])
    expect(todo([y, z], [full(z)]).map((r) => r.id)).toEqual(['malo-z:\\', 'miejsce-C:\\Kopie'])
  })
  it('lists places from the largest, without those marked „nie ruszać”', () => {
    const rows = todo([volume()], [scan({ places: [place('Windows.old', 9 * GB), place('$Recycle.Bin', 20 * GB), place('Inne', 50 * GB, true)] })])
    expect(rows.map((r) => [r.title, r.bytes! / GB])).toEqual([
      ['Kosz na dysku C:', 20],
      ['Windows.old na dysku C:', 9]
    ])
  })
  it('asks for the disk of Windows first and for a network one last, whatever their size', () => {
    const d = volume({ letter: 'D', path: 'D:\\', serial: 'd', system: false, usedBytes: 604 * GB })
    const e = volume({ letter: 'E', path: 'E:\\', serial: 'e', system: false, usedBytes: 900 * GB })
    const n = volume({ kind: 'network', letter: 'N', path: 'N:\\', serial: '', system: false, method: 'walk', drives: [], usedBytes: 2200 * GB })
    const rows = todo([n, d, e, volume()], [])
    expect(rows.map((r) => r.title)).toEqual(['Zeskanuj dysk C:', 'Zeskanuj dysk E:', 'Zeskanuj dysk D:', 'Zeskanuj dysk N:'])
    // What a click does differs, and what the first one gives is worth a word.
    expect(rows[0]!.detail).toContain('„Czyszczenie” i „Stare pliki”')
    expect(rows[3]!.detail).toContain('zaczniesz go na ekranie „Dysk”')
    for (const r of rows.slice(1)) expect(r.detail).not.toContain('Czyszczenie')
    const old = todo([n, d, volume()], [scan({ volume: n, id: 'n' }), scan({ volume: d, id: 'd' }), scan()], 121 * DAY)
    expect(old.map((r) => r.title)).toEqual(['Zeskanuj dysk C: ponownie', 'Zeskanuj dysk D: ponownie', 'Zeskanuj dysk N: ponownie'])
  })
  it('leads to the cleaning with what the disk page cannot remove, and to the disk with the same names elsewhere', () => {
    const at = (path: string, disk = 'C:\\'): NodeRow => ({ ...place(path.split('\\').at(-1)!, GB), path: disk + path })
    const rows = todo([volume()], [scan({ places: WORTH.map((path) => at(path)) })])
    const led = Object.fromEntries(rows.map((r) => [r.title.split(' na ')[0], [r.page, r.open?.category]]))
    expect(led).toEqual({ Kosz: ['clean', 'recycle-bin'], 'Windows.old': ['clean', 'windows-old'], 'MEMORY.DMP': ['clean', 'memory-dumps'], LiveKernelReports: ['clean', 'memory-dumps'] })
    for (const r of rows) expect(categoryOf(r.open!.category!)?.name, r.title).toBeTruthy()
    // The folder on the disk holds the bins of all accounts: another number than that of the category.
    expect(rows.find((r) => r.title.startsWith('Kosz'))!.detail).toContain('opróżnia tylko Twój Kosz')
    const d = volume({ letter: 'D', path: 'D:\\', serial: 'd', system: false })
    const other = todo([d], [scan({ volume: d, places: WORTH.map((path) => at(path, 'D:\\')) })])
    expect(other.map((r) => [r.title.split(' na ')[0], r.page])).toEqual([['Kosz', 'clean'], ['Windows.old', 'disk'], ['MEMORY.DMP', 'disk'], ['LiveKernelReports', 'disk']])
    const fat = { ...d, fs: 'exFAT' }
    expect(todo([fat], [scan({ volume: fat, places: [at('$Recycle.Bin', 'D:\\')] })])).toMatchObject([{ page: 'disk' }])
  })
  it('puts an incomplete scan and a full disk before the numbers', () => {
    const bad = scan({ balance: { ...scan().balance, complete: false, reasons: ['Powód.'] }, places: [place('Windows.old', 9 * GB)] })
    expect(todo([volume({ freeBytes: 8 * GB })], [bad]).map((r) => r.id)).toEqual(['malo-c c:\\', 'niepelny-c c:\\', 'miejsce-C:\\Windows.old'])
  })
  it('knows nothing about a copy of a disk: it has the same number, but nobody has scanned it', () => {
    const copy = volume({ letter: 'D', path: 'D:\\', system: false, usedBytes: 9 * GB })
    const rows = todo([volume(), copy], [scan({ places: [place('$Recycle.Bin', 3 * GB)] })])
    expect(rows.map((r) => [r.title, r.bytes! / GB])).toEqual([
      ['Zeskanuj dysk D:', 9],
      ['Kosz na dysku C:', 3]
    ])
    const bad = scan({ balance: { ...scan().balance, complete: false, reasons: ['Powód.'] } })
    const both = todo([volume(), copy], [bad, { ...bad, id: 's2', volume: copy }], 121 * DAY)
    expect(both).toHaveLength(4)
    expect(new Set(both.map((r) => r.id)).size).toBe(4)
  })
  it('says what could not be looked at: a silent disk, a result that does not open', () => {
    const rows = scanTodos({ volumes: [volume()], scans: [scan()], overviews: [], silent: [{ path: 'E:\\', detail: 'Dysk jest zablokowany.' }], unopened: [{ id: 's1', error: 'Plik jest zajęty.' }], now: 100 * DAY })
    expect(rows.map((r) => [r.title, r.detail])).toEqual([
      ['Nie da się teraz zeskanować E:\\', 'Dysk jest zablokowany.'],
      ['Nie udało się otworzyć skanu dysku C:', 'Plik jest zajęty.']
    ])
  })
  it('sends to the settings when „nie ruszać” may be incomplete', () => {
    const rows = scanTodos({ volumes: [volume()], scans: [scan()], overviews: [], settings: 'damaged', now: 100 * DAY })
    expect(rows).toMatchObject([{ title: 'Sprawdź listę „nie ruszać”', page: 'settings', bytes: null }])
  })
  it('asks again after two weeks', () => expect(todo([volume()], [scan()], 121 * DAY)[0]).toMatchObject({ title: 'Zeskanuj dysk C: ponownie', detail: 'Ostatni skan ma 21 dni.' }))
})

const inBin = (bytes: number, expired: boolean, files = 1): QuarantineItem => ({ id: `q${bytes}`, path: 'C:\\Users\\Test\\plik', dir: false, bytes, files, movedAt: 0, expired, reason: '' })
const program = (name: string, o: Partial<ProgramRow> = {}): ProgramRow => ({
  id: name,
  name,
  publisher: null,
  version: null,
  source: 'windows',
  installedAt: 0,
  folder: `C:\\Program Files\\${name}`,
  executables: [],
  claimedBytes: null,
  canUninstall: true,
  builtIn: false,
  essential: null,
  lastUsed: null,
  state: 'nieuzywany',
  why: null,
  bytes: GB,
  scan: null,
  keepReason: null,
  ...o
})
const list = (rows: ProgramRow[]): ProgramsList => ({ rows, gaps: [], months: 6, historySince: null, profile: null })

describe('binTodos', () => {
  it('says nothing about what still waits for its time', () => expect(binTodos([inBin(GB, false)])).toEqual([]))
  it('adds up only what is ready and leads to the quarantine', () => {
    expect(binTodos([inBin(3 * GB, true, 5), inBin(GB, true), inBin(9 * GB, false)])).toMatchObject([
      { title: 'Kwarantanna: gotowe do usunięcia 4,0\u00a0GB', bytes: 4 * GB, page: 'quarantine', group: 'miejsce' }
    ])
  })
  it('promises only what will come back and names the rest', () => {
    const shared = { ...inBin(5 * GB, true, 2), shared: true }
    const [some] = binTodos([inBin(3 * GB, true), shared])
    expect(some).toMatchObject({ title: 'Kwarantanna: gotowe do usunięcia 3,0\u00a0GB', bytes: 3 * GB })
    expect(some!.detail).toContain('2\u00a0pozycje, 3\u00a0pliki.')
    expect(some!.detail).toContain('Poza tą sumą: 1\u00a0pozycja, 5,0\u00a0GB.')
    expect(some!.detail).toContain('nie wiadomo, ile miejsca wróci')
    expect(binTodos([shared])).toMatchObject([{ title: 'Kwarantanna: gotowe do usunięcia', bytes: null, top: true }])
    expect(binTodos([inBin(3 * GB, true)])[0]!.detail).not.toContain('Poza tą sumą')
  })
  it('stands above every other item, also above larger ones and those without a number', () => {
    const items = sortTodos([...todo([volume()], []), ...todo([volume({ freeBytes: GB })], [scan()]), ...binTodos([inBin(1024, true)])])
    expect(items[0]!.page).toBe('quarantine')
  })
})

describe('cleanTodos', () => {
  const row = (id: string, bytes: number | null, o: Partial<CleanRow['category']> = {}): CleanRow => ({
    category: { id, name: id, group: 'bezpieczne', ...o } as CleanRow['category'],
    bytes,
    files: 1,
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
    running: []
  })
  it('counts only what its maker calls safe, and names the largest', () => {
    const rows = [row('mała', GB), row('duża', 3 * GB), row('do przejrzenia', 50 * GB, { group: 'do-przejrzenia' }), row('konta', 9 * GB, { sensitive: true }), row('nieznana', null)]
    expect(cleanTodos(rows, new Map())).toMatchObject([{ bytes: 4 * GB, page: 'clean', group: 'miejsce', detail: '2\u00a0kategorie, najwięcej: duża, mała.' }])
  })
  it('says nothing about a little', () => {
    expect(cleanTodos([row('mała', 100 * 1024 * 1024)], new Map())).toEqual([])
    expect(cleanTodos([], new Map())).toEqual([])
  })
})

describe('oldTodos', () => {
  const disk = (letter: string, total: number, bytes: number, date: 'otwarcie' | 'zmiana' = 'zmiana') => ({ volume: volume({ letter, path: `${letter}:\\`, serial: letter }), scanId: `s-${letter}`, scannedAt: 100 * DAY, total, bytes, date })
  it('one entry for a disk, with the date it was judged by, and it opens that very scan', () => {
    expect(oldTodos([disk('C', 3, 40 * GB), disk('D', 0, 0), disk('E', 1, GB, 'otwarcie')])).toMatchObject([
      { id: 'stare-C c:\\', title: 'Stare pliki na dysku C:', detail: '3\u00a0duże pliki bez zmiany od ponad roku.', bytes: 40 * GB, page: 'old', open: { scanId: 's-C' } },
      { id: 'stare-E e:\\', detail: '1\u00a0duży plik bez otwarcia od ponad roku.', bytes: GB }
    ])
  })
})

it('two network disks without a number have an entry each', () => {
  const net = (letter: string) => ({ volume: volume({ kind: 'network', letter, path: `${letter}:\\`, serial: '' }), scanId: letter, scannedAt: DAY, total: 1, bytes: GB, date: 'zmiana' as const })
  expect(new Set(oldTodos([net('Y'), net('Z')]).map((t) => t.id)).size).toBe(2)
})

describe('steady', () => {
  const item = (id: string) => ({ id }) as ReturnType<typeof scanTodos>[number]
  const ids = (shown: string[], now: string[]) => steady(shown, now.map(item)).map((t) => t.id)
  it('leaves what is on view in its place and puts what came later at the end, in its own order', () => {
    expect(ids(['b', 'a'], ['a', 'nowy', 'b', 'drugi'])).toEqual(['b', 'a', 'nowy', 'drugi'])
    expect(ids(['b', 'usunięty', 'a'], ['a', 'b'])).toEqual(['b', 'a'])
    expect(ids([], ['a', 'b'])).toEqual(['a', 'b'])
  })
})

describe('programTodos', () => {
  it('says nothing without a program called unused', () => {
    expect(programTodos(list([program('A', { state: 'uzywany' }), program('B', { state: 'nie-wiadomo' }), program('C', { state: 'zostaw' })]))).toEqual([])
  })
  it('counts the unused ones with the sizes of the page', () => {
    const rows = [program('A', { bytes: 3 * GB }), program('B'), program('C', { state: 'uzywany', bytes: 50 * GB })]
    expect(unusedTotal(rows)).toEqual({ count: 2, bytes: 4 * GB, unknown: 0 })
    expect(programTodos(list(rows))).toMatchObject([{ title: 'Nieużywane programy: 2', bytes: 4 * GB, page: 'programs', group: 'miejsce' }])
    expect(programTodos(list(rows))[0]!.detail).toContain('od 6\u00a0miesięcy')
  })
  it('never writes an unknown size as zero', () => {
    const rows = [program('A', { bytes: null }), program('B', { bytes: null, folder: null })]
    expect(unusedTotal(rows)).toEqual({ count: 2, bytes: null, unknown: 2 })
    expect(programTodos(list([program('A'), program('B', { bytes: null })]))[0]!.detail).toContain('Rozmiaru 1 z nich nie wiadomo.')
  })
  it('with no size known does not stand above the places that have one', () => {
    const items = sortTodos([...programTodos(list([program('A', { bytes: null })])), ...todo([volume()], [scan({ places: [place('Windows.old', 9 * GB)] })])])
    expect(items.map((t) => t.id)).toEqual(['miejsce-C:\\Windows.old', 'programy'])
  })
  it('counts a folder once, also when one program lies inside another or two share it', () => {
    const rows = [
      program('Biblioteka', { folder: 'C:\\Gry', bytes: 10 * GB }),
      program('Gra', { folder: 'c:\\gry\\Gra', bytes: 4 * GB }),
      program('Dodatek', { folder: 'C:\\Gry\\', bytes: 10 * GB }),
      program('Obok', { folder: 'C:\\Gry 2', bytes: GB })
    ]
    expect(unusedTotal(rows)).toEqual({ count: 4, bytes: 11 * GB, unknown: 0 })
  })
})

describe('scanTodos and the quarantine', () => {
  it('leaves out a place already moved there', () => {
    expect(todo([volume()], [scan({ places: [{ ...place('Windows.old', 9 * GB), inBin: true }] })])).toEqual([])
  })
})

describe('the date of the scan behind a number (D8)', () => {
  const at = (day: number): number => new Date(2026, 11, day, 12).getTime()
  it('a place and old files have the date of their own scan', () => {
    const c = scan({ finishedAt: at(28), places: [place('Windows.old', 9 * GB)] })
    const d = scan({ id: 's2', volume: volume({ letter: 'D', path: 'D:\\', serial: 'd' }), finishedAt: at(20), places: [{ ...place('Gry', 5 * GB), path: 'D:\\Gry' }] })
    expect(todo([volume(), volume({ letter: 'D', path: 'D:\\', serial: 'd' })], [c, d], at(29)).map((t) => scanWords(t))).toEqual(['według skanu z 28.12.2026', 'według skanu z 20.12.2026'])
    expect(oldTodos([{ volume: volume(), scanId: 's1', scannedAt: at(28), total: 1, bytes: GB, date: 'zmiana' }]).map((t) => scanWords(t))).toEqual(['według skanu z 28.12.2026'])
  })
  it('programs have the dates of the scans their sizes come from, and no other', () => {
    const measured = (name: string, day: number, o: Partial<ProgramRow> = {}): ProgramRow => program(name, { scan: { id: name, node: 1, at: at(day) }, ...o })
    expect(programTodos(list([measured('A', 28), measured('B', 1, { state: 'uzywany' })])).map((t) => scanWords(t))).toEqual(['według skanu z 28.12.2026'])
    expect(programTodos(list([measured('A', 28), measured('B', 20)])).map((t) => scanWords(t))).toEqual(['według skanów od 20.12.2026 do 28.12.2026'])
  })
  it('cleaning has the scan of the disks it counted, not of another one', () => {
    const row = (disks: string[]): CleanRow => ({ category: { id: 'temp', name: 'temp', group: 'bezpieczne' }, bytes: GB, disks }) as CleanRow
    const dates = new Map([['C:', at(28)], ['D:', at(20)]])
    expect(cleanTodos([row(['C:'])], dates).map((t) => scanWords(t))).toEqual(['według skanu z 28.12.2026'])
    expect(cleanTodos([row(['C:', 'D:'])], dates).map((t) => scanWords(t))).toEqual(['według skanów od 20.12.2026 do 28.12.2026'])
  })
  it('two scans of one day are one date, and an unknown date is not made up', () => {
    const item = programTodos(list([program('A')]))[0]!
    expect(scanWords({ ...item, scannedAt: [at(28), at(28) + 1000] })).toBe('według skanu z 28.12.2026')
    expect(scanWords({ ...item, scannedAt: [] })).toBe('według skanu')
  })
})
