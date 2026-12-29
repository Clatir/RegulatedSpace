import { describe, expect, it } from 'vitest'
import { ScanView } from '@scan/view'
import { F } from '@shared/scanFormat'
import { buildScan, type TestDir } from '../../helpers/rsscan'

const KB = 1024
const MB = 1024 * KB
const some = (n: number, bytes: number, name: (k: number) => string = (k) => `plik${k}.txt`): TestDir => Object.fromEntries(Array.from({ length: n }, (_, k) => [name(k), { alloc: Math.ceil(bytes / 4096) * 4096, size: bytes, mtime: 1000 + k }]))
const hash = (k: number): string => (k * 2654435761).toString(16).padStart(12, '0').slice(-12)
const view = (tree: TestDir): ScanView => new ScanView('s', buildScan({ tree }))
const crowds = (tree: TestDir) => view(tree).crowds().map((c) => ({ path: c.row.path, files: c.row.files }))
const local = (tree: TestDir): TestDir => ({ Users: { Test: { AppData: { Local: tree } } } })

describe('folders crowded with small files', () => {
  it('names the folder where they lie, not the one far above', () => {
    expect(crowds(local({ Komunikator: { 'app.exe': 90 * MB, Cache: { Cache_Data: some(1200, 3 * KB) } } }))).toEqual([{ path: 'C:\\Users\\Test\\AppData\\Local\\Komunikator\\Cache\\Cache_Data', files: 1200 }])
  })

  it('a cache spread over many folders is one place', () => {
    const spread = Object.fromEntries(Array.from({ length: 40 }, (_, k) => [k.toString(16).padStart(2, '0'), some(1100, 2 * KB)]))
    expect(crowds(local({ Program: { Pamiec: spread } }))).toEqual([{ path: 'C:\\Users\\Test\\AppData\\Local\\Program\\Pamiec', files: 44_000 }])
  })

  it('two caches of one program are two places, and those of two programs never one', () => {
    expect(crowds(local({ A: { Cache: some(1000, KB), 'Code Cache': some(1500, KB) }, B: some(1300, KB) })).map((c) => c.path.slice(28)).sort()).toEqual(['A\\Cache', 'A\\Code Cache', 'B'])
  })

  it('leaves out few files, large files and further names of the same ones', () => {
    expect(crowds({ Malo: some(999, KB), Zdjecia: some(1500, 5 * MB) })).toEqual([])
    const linked = Object.fromEntries(Array.from({ length: 1500 }, (_, k) => [`b${k}`, { alloc: 4096, link: `l${k}` }]))
    expect(crowds({ A: Object.fromEntries(Object.entries(linked).map(([n, v]) => [n, { ...v }])), B: linked })).toEqual([{ path: 'C:\\A', files: 1500 }])
  })

  it('leaves out what already lies in the quarantine', () => {
    expect(crowds({ '$RegulatedSpace.Quarantine': { '{1}': { item: some(3000, KB) } }, Inne: some(1000, KB) })).toEqual([{ path: 'C:\\Inne', files: 1000 }])
  })

  it('and in that of a share deeper on the disk, together with the folder that holds it', () => {
    expect(crowds({ Wspolny: { '$RegulatedSpace.Quarantine.siec': { '{1}': { item: some(3000, KB) } }, Notatki: some(1200, KB), ...some(1100, KB) } })).toEqual([{ path: 'C:\\Wspolny\\Notatki', files: 1200 }])
  })

  it('leaves out the copy of a move that has no name of its own yet, and the folder it lies in', () => {
    const copy = '~RegulatedSpace 0123456789abcdef0123456789abcdef.tmp'
    expect(crowds({ Archiwum: { [copy]: some(3000, KB), Notatki: some(1200, KB), ...some(1100, KB) } })).toEqual([{ path: 'C:\\Archiwum\\Notatki', files: 1200 }])
    expect(crowds({ [copy]: { Notatki: some(1200, KB) }, Inne: some(1000, KB) })).toEqual([{ path: 'C:\\Inne', files: 1000 }])
  })

  it('does not count what lies only in the cloud', () => {
    const away = Object.fromEntries(Array.from({ length: 5000 }, (_, k) => [`c${k}.jpg`, { alloc: 0, size: 3 * MB, flags: F.CLOUD | F.RECALL }]))
    expect(crowds({ Chmura: { ...away, ...some(900, KB) } })).toEqual([])
  })

  it('what lies in the cloud does not make large files small, nor hide the crowd next to them', () => {
    const away = (n: number): TestDir => Object.fromEntries(Array.from({ length: n }, (_, k) => [`c${k}.jpg`, { alloc: 0, size: 5 * MB, flags: F.CLOUD | F.RECALL }]))
    expect(crowds({ Zdjecia: { ...some(1000, 5 * MB), ...away(9000) } })).toEqual([])
    expect(crowds({ Chmura: { Zdjecia: { ...some(1000, 5 * MB), ...away(9000) }, Notatki: some(1200, KB) } })).toEqual([{ path: 'C:\\Chmura\\Notatki', files: 1200 }])
    // The number stays that of the row in „Foldery”; the average is of what takes the place.
    expect(view({ Dane: { ...some(1000, 3 * KB), ...away(9000) } }).crowds()).toMatchObject([{ row: { files: 10_000 }, here: 1000 }])
  })

  it('finds a crowd inside a folder of large files', () => {
    expect(crowds({ Gra: { 'dane.pak': 40_000 * MB, Teksty: some(2000, KB) } })).toEqual([{ path: 'C:\\Gra\\Teksty', files: 2000 }])
  })

  it('the largest first; what rounding up to clusters takes, the newest change and whether the names are random', () => {
    const v = view({ Zwykle: some(1000, 1 * KB), Losowe: some(1000, 5 * KB, (k) => `${hash(k)}.bin`) })
    const [a, b] = v.crowds()
    expect(a).toMatchObject({ row: { name: 'Losowe', alloc: 1000 * 8 * KB }, lost: 1000 * 3 * KB, newest: 1_999_000, random: true })
    expect(b).toMatchObject({ row: { name: 'Zwykle' }, lost: 1000 * 3 * KB, random: false })
  })

  it.each([
    ['f_00a1b2', true],
    ['3f2b9c0de1a47765', true],
    ['{6F9619FF-8B86-D011-B42D-00CF4FC964FF}.tmp', true],
    ['data_1a2b3c4d5e6f7a8b9c0d', true],
    ['IMG_20240102', false],
    ['raport końcowy.docx', false],
    ['tekstura_0001.bin', false],
    ['20240102', false]
  ])('%s: %s', (name, random) => {
    const v = view({ A: some(1000, KB, (k) => (k ? name.replace(/(?=\.[a-z]+$)|$/, String(k).padStart(3, '0')) : name)) })
    expect(v.crowds()[0]!.random).toBe(random)
  })
})
