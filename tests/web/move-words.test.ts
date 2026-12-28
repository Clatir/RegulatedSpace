import { describe, expect, it } from 'vitest'
import type { NodeRow } from '@shared/api'
import { F, type ScanVolume } from '@shared/scanFormat'
import { cloudReason, isCloud, moveReason } from '../../src/renderer/features/move/rules'
import { freedWords, movedWords, percentOf, phaseWords } from '../../src/renderer/features/move/words'

const GB = 1024 ** 3
const disk = (o: Partial<ScanVolume> = {}): ScanVolume => ({ letter: 'C', path: 'C:\\', label: '', fs: 'NTFS', serial: 'c', clusterBytes: 4096, totalBytes: 1, usedBytes: 1, freeBytes: 0, kind: 'internal', ...o }) as ScanVolume
const row = (o: Partial<NodeRow> = {}): NodeRow => ({ id: 5, name: 'film.mkv', path: 'C:\\Users\\Test\\film.mkv', dir: false, alloc: GB, size: GB, files: 1, mtime: 0, atime: 0, flags: 0, kind: 'filmy', otherNames: 0, note: null, keep: false, inBin: false, ...o }) as NodeRow

describe('what may be moved to another disk', () => {
  it("the user's own files, nothing that would stop working", () => {
    expect(moveReason(row(), disk())).toBeNull()
    expect(moveReason(row({ kind: 'system' }), disk())).toContain('Windowsa')
    expect(moveReason(row({ kind: 'programy' }), disk())).toContain('programu')
    expect(moveReason(row({ kind: 'gry' }), disk())).toContain('gry')
    expect(moveReason(row({ kind: 'kosz' }), disk())).toContain('Koszu')
    expect(moveReason(row({ keep: true }), disk())).toContain('nie ruszać')
    expect(moveReason(row({ inBin: true }), disk())).toContain('kwarantannie')
    expect(moveReason(row({ flags: F.SURROGATE }), disk())).toContain('dowiązanie')
    // A second name of the same file is an ordinary file.
    expect(moveReason(row({ flags: F.LINK }), disk())).toBeNull()
  })
  it('only from an internal NTFS disk', () => {
    expect(moveReason(row(), disk({ kind: 'network' }))).toContain('Z tego dysku')
    expect(moveReason(row(), disk({ fs: 'exFAT' }))).toContain('Z tego dysku')
  })
})

describe('what may stay only in the cloud', () => {
  it('needs something on the disk to give back', () => {
    expect(isCloud(row())).toBe(false)
    expect(isCloud(row({ flags: F.CLOUD }))).toBe(true)
    expect(isCloud(row({ flags: F.RECALL }))).toBe(true)
    expect(cloudReason(row({ flags: F.CLOUD }))).toBeNull()
    expect(cloudReason(row({ flags: F.CLOUD, alloc: 0 }))).toBe('Ten plik jest już tylko w chmurze.')
    expect(cloudReason(row({ dir: true, alloc: 0 }))).toBe('Wszystko tutaj jest już tylko w chmurze.')
    expect(cloudReason(row({ keep: true }))).toContain('nie ruszać')
  })
})

describe('the words about it', () => {
  it('no per cent before it is known how much there is', () => {
    expect(percentOf(null)).toBeNull()
    expect(percentOf({ phase: 'check', done: 0, total: 0 } as never)).toBeNull()
    expect(percentOf({ phase: 'copy', done: 1, total: 4 } as never)).toBe(25)
    expect(phaseWords(null)).toBe('Zaczynam')
  })
  const moved = { path: 'C:\\a', to: 'D:\\a', files: 2, bytes: 3 * GB, shared: 0, stayed: null } as never as Parameters<typeof movedWords>[0]
  it('says where the original is and never that the space is back', () => {
    expect(movedWords(moved)).toBe('Kopia jest zgodna z oryginałem: 2\u00a0pliki, 3,0\u00a0GB. Oryginał leży w kwarantannie. Miejsce na starym dysku wróci dopiero po opróżnieniu kwarantanny.')
    expect(movedWords({ ...moved, shared: 1 } as never)).toContain('nie wróci')
    expect(movedWords({ ...moved, stayed: 'Plik zmienił się w trakcie.' })).toBe('Kopia jest gotowa, ale oryginał został na swoim miejscu, więc są teraz dwie. Plik zmienił się w trakcie.')
  })
  it('the cloud: what was asked for, what already was so and what could not be', () => {
    expect(freedWords({ freed: 1, already: 0, skipped: 0, bytes: GB, reasons: [] } as never)).toContain('Tylko w chmurze zostanie: 1\u00a0plik, teraz 1,0\u00a0GB na dysku.')
    expect(freedWords({ freed: 0, already: 4, skipped: 0, bytes: 0, reasons: [] } as never)).toBe('Wszystko było już tylko w chmurze.')
    expect(freedWords({ freed: 0, already: 4, skipped: 1, bytes: 0, reasons: [] } as never)).toBe('Nic się nie zmieniło.')
  })
})
