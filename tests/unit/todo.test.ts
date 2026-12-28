import { describe, expect, it } from 'vitest'
import type { NodeRow, ScanOverview, VolumeInfo } from '@shared/api'
import { scanTodos } from '@shared/todo'

const GB = 1024 ** 3
const DAY = 24 * 60 * 60_000
const volume = (o: Partial<VolumeInfo> = {}): VolumeInfo => ({ letter: 'C', path: 'C:\\', label: '', fs: 'NTFS', serial: 'c', clusterBytes: 4096, totalBytes: 500 * GB, usedBytes: 300 * GB, freeBytes: 200 * GB, kind: 'internal', system: true, method: 'mft', drives: [0], ...o })
const place = (name: string, alloc: number, keep = false): NodeRow => ({ id: 5, name, path: `C:\\${name}`, dir: true, alloc, size: alloc, files: 1, mtime: 0, atime: 0, flags: 1, kind: 'system', otherNames: 0, note: 'Opis.', keep })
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
  places: [],
  ...o
})
const todo = (v: VolumeInfo[], s: ScanOverview[], now = 100 * DAY) => scanTodos({ volumes: v, scans: s, overviews: s, now })

describe('scanTodos', () => {
  it('asks for a first scan, with what Windows says is used', () => {
    expect(todo([volume()], [])).toMatchObject([{ title: 'Zeskanuj dysk C:', bytes: 300 * GB, page: 'disk', open: { volume: 'C:\\' } }])
  })
  it('has nothing to say about a scanned disk in order', () => expect(todo([volume()], [scan()])).toEqual([]))
  it('leaves network folders alone', () => expect(todo([volume({ kind: 'network' })], [])).toEqual([]))
  it('lists places from the largest, without those marked „nie ruszać”', () => {
    const rows = todo([volume()], [scan({ places: [place('Windows.old', 9 * GB), place('$Recycle.Bin', 20 * GB), place('Inne', 50 * GB, true)] })])
    expect(rows.map((r) => [r.title, r.bytes! / GB])).toEqual([
      ['Kosz na dysku C:', 20],
      ['Windows.old na dysku C:', 9]
    ])
  })
  it('puts an incomplete scan and a full disk before the numbers', () => {
    const bad = scan({ balance: { ...scan().balance, complete: false, reasons: ['Powód.'] }, places: [place('Windows.old', 9 * GB)] })
    expect(todo([volume({ freeBytes: 8 * GB })], [bad]).map((r) => r.id)).toEqual(['malo-c', 'niepelny-c', 'miejsce-C:\\Windows.old'])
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
