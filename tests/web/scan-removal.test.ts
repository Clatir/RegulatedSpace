/** What „Usuń” on the disk page may offer at all, and what the numbers of its button are. */
import { describe, expect, it } from 'vitest'
import type { NodeRow } from '@shared/api'
import { F, type ScanVolume } from '@shared/scanFormat'
import type { ProgramRow } from '@shared/programs'
import { blockReason, outermost, removalNote, removalTotals, staysTaken } from '../../src/renderer/features/scan/removal'

const GB = 1024 ** 3
const volume: ScanVolume = { letter: 'C', path: 'C:\\', label: '', fs: 'NTFS', serial: 'c', clusterBytes: 4096, totalBytes: 500 * GB, kind: 'internal', system: true }
const row = (path: string, o: Partial<NodeRow> = {}): NodeRow => ({ id: 7, name: path.split('\\').at(-1)!, path, dir: true, alloc: GB, size: GB, files: 3, mtime: 0, atime: 0, flags: F.DIR, kind: 'inne', otherNames: 0, note: null, keep: false, inBin: false, gone: false, ...o })
const why = (path: string, o: Partial<NodeRow> = {}, v: Partial<ScanVolume> = {}) => blockReason(row(path, o), { ...volume, ...v })

describe('blockReason', () => {
  it('lets the user’s own files and folders go', () => {
    for (const path of ['C:\\Users\\Test\\Videos\\film.mp4', 'C:\\Users\\Test\\Downloads', 'C:\\Windows.old', 'C:\\XboxGames\\Gra', 'C:\\Program Files\\Stary Program', 'C:\\$Recycle.Bin\\S-1-5-21-1\\stary.mp4', 'C:\\ProgramData\\Gra'])
      expect(why(path), path).toBeNull()
  })
  it('says why for what the user marked or already moved', () => {
    expect(why('C:\\Users\\Test\\a', { keep: true })).toContain('nie ruszać')
    expect(why('C:\\Users\\Test\\a', { inBin: true })).toContain('w kwarantannie')
  })
  it('keeps off a disk of this computer without NTFS, for the quarantine does not work there', () => {
    expect(why('E:\\a', {}, { fs: 'exFAT', path: 'E:\\' })).toContain('NTFS')
  })
  it('lets things on a network disk go, whatever system of files its server has', () => {
    const net = (path: string, o: Partial<NodeRow> = {}, fs = 'NTFS') => why(path, o, { kind: 'network', path: 'N:\\', letter: 'N', fs })
    for (const fs of ['NTFS', 'exFAT', 'ext4', '']) expect(net('N:\\Filmy\\a.mkv', {}, fs), fs).toBeNull()
    // Names that mean something only on the disk of Windows: only the agent can see whether this is one.
    for (const path of ['N:\\Users', 'N:\\Boot', 'N:\\Windows\\obraz.iso']) expect(net(path), path).toBeNull()
    expect(net('N:\\', { id: 0 })).not.toBeNull()
    expect(net('N:\\a', { keep: true })).toContain('nie ruszać')
    expect(net('N:\\$RegulatedSpace.Quarantine\\x')).toContain('Kwarantanna')
  })
  it('keeps off what the server of a network disk keeps for itself', () => {
    const net = (path: string) => why(path, {}, { kind: 'network', path: 'N:\\', letter: 'N' })
    for (const path of ['N:\\#recycle', 'N:\\$RECYCLE.BIN\\S-1-5-21-1\\a', 'N:\\Filmy\\#recycle\\a']) expect(net(path), path).toContain('Kosz serwera')
    for (const path of ['N:\\#snapshot', 'N:\\.snapshot\\nocny', 'N:\\Filmy\\@eaDir', 'N:\\System Volume Information']) expect(net(path), path).toContain('dane serwera')
  })
  it('keeps off the cloud', () => {
    expect(why('C:\\Users\\Test\\OneDrive\\a.docx', { flags: F.CLOUD })).toContain('chmur')
    expect(why('C:\\Users\\Test\\OneDrive\\b.docx', { flags: F.CLOUD | F.RECALL })).toContain('chmur')
  })
  it('keeps off Windows, the boot files and the folders nobody may take whole', () => {
    for (const path of ['C:\\Windows', 'C:\\WINDOWS\\Temp\\x.log', 'C:\\pagefile.sys', 'C:\\hiberfil.sys', 'C:\\swapfile.sys', 'C:\\EFI\\boot', 'C:\\System Volume Information', 'C:\\$Recycle.Bin', 'C:\\Program Files', 'C:\\Program Files (x86)', 'C:\\ProgramData', 'C:\\Users', 'C:\\Users\\Test', 'C:\\Program Files\\WindowsApps\\a', 'C:\\ProgramData\\Microsoft\\x', 'D:\\$RegulatedSpace.Quarantine\\x'])
      expect(why(path), path).not.toBeNull()
  })
  it('keeps off the whole disk and a folder nobody could read', () => {
    expect(why('C:\\', { id: 0 })).not.toBeNull()
    expect(why('C:\\Users\\Test\\tajne', { flags: F.DIR | F.DENIED })).toContain('nie wiadomo')
  })
})

describe('what the question says besides the size', () => {
  const program = { id: 'a', name: 'Edytor' } as ProgramRow
  it('a virtual disk is a whole system, and a folder of a program is not a leftover', () => {
    expect(removalNote(row('C:\\x\\ext4.vhdx', { dir: false, kind: 'maszyny' }), null)).toContain('wszystko, co jest w środku')
    expect(removalNote(row('C:\\x'), { programs: [program], how: 'czesc', why: '' })).toContain('„Odinstaluj”')
    expect(removalNote(row('C:\\x'), { programs: [program], how: 'dane', why: '' })).toContain('może stracić ustawienia')
    expect(removalNote(row('C:\\x'), { programs: [program, { ...program, name: 'Gra' }], how: 'wokol', why: '' })).toBe('Leżą tu programy: „Edytor”, „Gra”. Lepiej je odinstalować.')
    expect(removalNote(row('C:\\x'), null)).toBeUndefined()
    expect(removalNote(row('D:\\strona', { kind: 'kod' }), null)).toContain('czy masz jego kopię')
    expect(removalNote(row('D:\\dane.json', { dir: false, kind: 'kod' }), null)).toBeUndefined()
    expect(removalNote(row('D:\\Archiwum\\~RegulatedSpace 0123456789abcdef0123456789abcdef.tmp\\film.mkv', { dir: false, kind: 'filmy' }), null)).toContain('czy oryginał jest na swoim miejscu')
  })
})

describe('files with names outside the folder', () => {
  it('the question says how much will not come back, in the same words as at a file', () => {
    const file = removalNote(row('C:\\a.mkv', { dir: false, otherNames: 1 }), null)!
    const folder = removalNote(row('C:\\Filmy', { outside: 5 * GB }), null)!
    for (const said of [file, folder]) expect(said).toContain('nie wróci, dopóki one zostają')
    expect(folder).toContain('5,0\u00a0GB')
    expect(removalNote(row('C:\\Filmy'), null)).toBeUndefined()
  })
  it('the result knows them too', () => {
    expect(staysTaken([row('C:\\Filmy', { outside: 5 * GB })])).toBe(true)
    expect(staysTaken([row('C:\\a.mkv', { dir: false, otherNames: 1 })])).toBe(true)
    expect(staysTaken([row('C:\\Filmy'), row('C:\\b.mkv', { dir: false })])).toBe(false)
  })
})

it('keeps off a quarantine that was set aside: the service refuses it as well', () => {
  expect(why('C:\\$RegulatedSpace.Quarantine.obcy-1\\film.mkv')).toContain('nie wiadomo, kto go założył')
})

describe('the chosen places', () => {
  const folder = row('C:\\Users\\Test\\Videos', { id: 1, alloc: 10 * GB, files: 5 })
  const inside = row('C:\\Users\\Test\\Videos\\film.mp4', { id: 2, dir: false, alloc: 4 * GB, files: 1 })
  const beside = row('C:\\Users\\Test\\Videos 2', { id: 3, alloc: GB, files: 2 })
  it('counts what lies in a chosen folder once', () => {
    expect(outermost([inside, folder, beside, folder])).toEqual([folder, beside])
    expect(removalTotals(outermost([inside, folder, beside]))).toEqual({ files: 7, bytes: 11 * GB })
  })
})
