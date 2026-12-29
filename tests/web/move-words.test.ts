import { describe, expect, it } from 'vitest'
import type { NodeRow } from '@shared/api'
import { F, type ScanVolume } from '@shared/scanFormat'
import { cloudReason, isCloud, moveReason } from '../../src/renderer/features/move/rules'
import { freedWords, movedTitle, movedWords, percentOf, phaseWords, pinWords } from '../../src/renderer/features/move/words'

const GB = 1024 ** 3
const disk = (o: Partial<ScanVolume> = {}): ScanVolume => ({ letter: 'C', path: 'C:\\', label: '', fs: 'NTFS', serial: 'c', clusterBytes: 4096, totalBytes: 1, usedBytes: 1, freeBytes: 0, kind: 'internal', ...o }) as ScanVolume
const row = (o: Partial<NodeRow> = {}): NodeRow => ({ id: 5, name: 'film.mkv', path: 'C:\\Users\\Test\\film.mkv', dir: false, alloc: GB, size: GB, files: 1, mtime: 0, atime: 0, flags: 0, kind: 'filmy', otherNames: 0, note: null, keep: false, inBin: false, ...o }) as NodeRow

describe('what may be moved to another disk', () => {
  it("the user's own files, nothing that would stop working", () => {
    expect(moveReason(row(), disk())).toBeNull()
    expect(moveReason(row({ kind: 'system' }), disk())).toContain('Windowsa')
    expect(moveReason(row({ kind: 'gry' }), disk())).toContain('gry')
    expect(moveReason(row({ kind: 'kosz' }), disk())).toContain('Koszu')
    expect(moveReason(row({ keep: true }), disk())).toContain('nie ruszać')
    expect(moveReason(row({ inBin: true }), disk())).toContain('kwarantannie')
    expect(moveReason(row({ flags: F.SURROGATE }), disk())).toContain('dowiązanie')
    // A second name of the same file is an ordinary file.
    expect(moveReason(row({ flags: F.LINK }), disk())).toBeNull()
  })
  it('the place says that it belongs to a program, not the ending of the name', () => {
    for (const path of ['C:\\Program Files\\Edytor\\edytor.exe', 'c:\\program files (x86)\\Edytor', 'C:\\ProgramData\\Edytor\\x.dll', 'C:\\Users\\Test\\AppData\\Local\\Edytor\\x.exe']) expect(moveReason(row({ path, kind: 'programy' }), disk()), path).toContain('programu')
    // An old installer, or a whole folder of them, is a file of the user.
    for (const path of ['C:\\Users\\Test\\Downloads\\sterownik.exe', 'C:\\Users\\Test\\Downloads\\Instalatory', 'D:\\Program Files kopia\\x.exe']) expect(moveReason(row({ path, kind: 'programy' }), disk()), path).toBeNull()
  })
  it('not the files of a virtual machine, wherever they are', () => {
    for (const path of ['C:\\Users\\Test\\AppData\\Local\\wsl\\ext4.vhdx', 'D:\\Maszyny\\dysk.vmdk']) expect(moveReason(row({ path, kind: 'maszyny' }), disk()), path).toContain('Przenieś ją w programie, w którym działa')
  })
  it('from a network disk with any system of files, and from an NTFS disk of this computer', () => {
    for (const fs of ['NTFS', 'ext4', '']) expect(moveReason(row({ path: 'Z:\\Filmy\\film.mkv' }), disk({ kind: 'network', letter: 'Z', path: 'Z:\\', fs })), fs).toBeNull()
    expect(moveReason(row({ path: 'Z:\\#recycle\\film.mkv' }), disk({ kind: 'network', letter: 'Z', path: 'Z:\\' }))).toContain('Kosz serwera')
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
  it('is about the folders of a cloud on this computer, not about a network disk', () => {
    expect(cloudReason(row({ flags: F.CLOUD }), disk({ kind: 'network' }))).toContain('na dyskach tego komputera')
  })
})

describe('the words about it', () => {
  it('no per cent before it is known how much there is', () => {
    expect(percentOf(null)).toBeNull()
    expect(percentOf({ phase: 'check', done: 0, total: 0 } as never)).toBeNull()
    expect(percentOf({ phase: 'copy', done: 1, total: 4 } as never)).toBe(25)
    expect(phaseWords(null)).toBe('Zaczynam')
  })
  const moved = { path: 'C:\\a', to: 'D:\\a', files: 2, bytes: 3 * GB, shared: 0, original: 'bin', why: null } as never as Parameters<typeof movedWords>[0]
  it('says where the original is and never that the space is back', () => {
    expect(movedWords(moved)).toBe('Kopia jest zgodna z oryginałem: 2\u00a0pliki, 3,0\u00a0GB. Oryginał leży w kwarantannie. Miejsce na starym dysku wróci dopiero po opróżnieniu kwarantanny.')
    expect(movedWords({ ...moved, shared: 1 } as never)).toContain('nie wróci')
    expect(movedWords({ ...moved, original: 'place', why: 'Plik zmienił się w trakcie.' })).toBe('Kopia jest gotowa, ale oryginał został na swoim miejscu, więc są teraz dwie. Plik zmienił się w trakcie.')
  })
  it('the title promises only what happened', () => {
    expect(movedTitle(moved, 'film.mkv')).toBe('Przeniesiono „film.mkv”')
    for (const original of ['place', 'changed', 'unknown'] as const) expect(movedTitle({ ...moved, original, why: 'x' }, 'film.mkv')).toMatch(/^Kopia gotowa/)
  })
  it('the last change is only in the quarantine: it has to come back before that is emptied', () => {
    const words = movedWords({ ...moved, original: 'changed', why: 'Nie wróciła sama.' })
    expect(words).toMatch(/leży w kwarantannie\. Przywróć go, zanim ją opróżnisz\. Nie wróciła sama\.$/)
    expect(words).not.toContain('na swoim miejscu')
  })
  it('without an answer it does not say where the original is', () => {
    expect(movedWords({ ...moved, original: 'unknown', why: 'Usługa nie odpowiada.' })).toBe('Kopia jest gotowa, ale nie wiadomo, gdzie jest oryginał. Zanim coś usuniesz, zajrzyj na jego miejsce i do kwarantanny: ta kopia może być jedyna. Usługa nie odpowiada.')
  })
  it('the cloud: what was asked for, what already was so and what could not be', () => {
    expect(freedWords({ freed: 1, already: 0, skipped: 0, bytes: GB, reasons: [] } as never)).toContain('Tylko w chmurze zostanie: 1\u00a0plik, teraz 1,0\u00a0GB na dysku.')
    // When the space comes back is up to the cloud, and nobody here knows it.
    expect(freedWords({ freed: 1, already: 0, skipped: 0, bytes: GB, reasons: [] } as never)).not.toMatch(/minut|zwykle|zaraz|wkrótce/)
    expect(freedWords({ freed: 0, already: 4, skipped: 0, bytes: 0, reasons: [] } as never)).toBe('Wszystko było już tylko w chmurze.')
    expect(freedWords({ freed: 0, already: 4, skipped: 1, bytes: 0, reasons: [] } as never)).toBe('Nic się nie zmieniło.')
  })
  it('the cloud: „zawsze zachowuj” goes away, and that is said before and after', () => {
    const KEPT = '„Zawsze zachowuj na tym urządzeniu”'
    expect(pinWords(row({ flags: F.CLOUD }))).toBeNull()
    expect(pinWords(row({ flags: F.CLOUD | F.PINNED }))).toBe(`Ten plik jest oznaczony ${KEPT}. Program zdejmie to oznaczenie, bo inaczej chmura nie zwolni miejsca.`)
    // What lies in a folder is not known here, so the sentence does not say that something is.
    expect(pinWords(row({ dir: true, flags: F.CLOUD }))).toBe(`Jeśli coś w tym folderze jest oznaczone ${KEPT}, program zdejmie to oznaczenie, bo inaczej chmura nie zwolni miejsca.`)
    expect(pinWords(row({ dir: true, flags: F.CLOUD | F.PINNED }))).toBe(`Ten folder jest oznaczony ${KEPT}. Program zdejmie to oznaczenie z niego i z tego, co jest w środku, bo inaczej chmura nie zwolni miejsca.`)
    const freed = { freed: 2, already: 0, skipped: 0, unpinned: 1, bytes: GB, reasons: [] }
    expect(freedWords(freed)).toContain(`Oznaczenie ${KEPT} zdjęte z: 1\u00a0miejsca.`)
    expect(freedWords({ ...freed, unpinned: 5 })).toContain('zdjęte z: 5\u00a0miejsc.')
    expect(freedWords({ ...freed, unpinned: 0 })).not.toContain('Zawsze')
    // Only the folder had it: not „nothing has changed”.
    expect(freedWords({ ...freed, freed: 0, skipped: 3, bytes: 0 })).toBe(`Żaden plik nie zwolni miejsca. Oznaczenie ${KEPT} zdjęte z: 1\u00a0miejsca.`)
    expect(freedWords({ ...freed, freed: 0, already: 3, bytes: 0 })).toBe(`Wszystko było już tylko w chmurze. Oznaczenie ${KEPT} zdjęte z: 1\u00a0miejsca.`)
  })
})
