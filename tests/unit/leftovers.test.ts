import { describe, expect, it } from 'vitest'
import { builtInNote } from '@shared/builtin'
import { type FolderAt, leftoversOf, simple } from '@shared/leftovers'
import type { ProgramEntry } from '@shared/programs'

const program = (o: Partial<ProgramEntry>): ProgramEntry => ({ id: 'p', name: 'Edytor Pro 3.1 (x64)', publisher: 'Zielona Firma Sp. z o.o.', version: '3.1', source: 'windows', installedAt: null, folder: 'C:\\Program Files\\EdytorPro', executables: [], claimedBytes: null, canUninstall: true, builtIn: false, essential: null, ...o })
const at = (path: string, inside: string[] = []): FolderAt => ({ path, inside })
const LOCAL = 'C:\\Users\\Test\\AppData\\Local'
const ROAMING = 'C:\\Users\\Test\\AppData\\Roaming'
const paths = (gone: ProgramEntry, left: ProgramEntry[], folders: FolderAt[]): string[] => leftoversOf(gone, left, folders).map((l) => l.path)

describe('simple', () => {
  it.each([
    ['Edytor Pro 3.1 (x64)', 'edytorpro'],
    ['Edytor-Pro', 'edytorpro'],
    ['Gra™ 2: Powrót', 'gra2powrót'],
    ['Gra 3', 'gra3'],
    ['7-Zip 24.09 (x64)', '7zip'],
    ['Notatnik v2', 'notatnik']
  ])('%s → %s', (a, b) => expect(simple(a)).toBe(b))
})

describe('leftoversOf', () => {
  it('finds the folder of the installation and the folders with the program’s own name', () => {
    expect(paths(program({}), [], [at('C:\\Program Files\\EdytorPro'), at(`${LOCAL}\\Edytor Pro`), at(`${ROAMING}\\edytorpro`), at(`${ROAMING}\\Edytor`), at(`${LOCAL}\\Inny`)])).toEqual(['C:\\Program Files\\EdytorPro', `${LOCAL}\\Edytor Pro`, `${ROAMING}\\edytorpro`])
  })
  it('looks into the folder of the maker, but never takes the maker’s folder itself', () => {
    expect(paths(program({}), [], [at(`${ROAMING}\\Zielona Firma`, ['EdytorPro', 'Wspólne'])])).toEqual([`${ROAMING}\\Zielona Firma\\EdytorPro`])
    const same = program({ name: 'Zielona Firma', folder: null })
    expect(paths(same, [program({ id: 'q', name: 'Kalkulator', folder: null })], [at(`${ROAMING}\\Zielona Firma`, ['Kalkulator'])])).toEqual([])
  })
  it('leaves the folder of a maker who has something else installed, also when it has no row on the list', () => {
    const f = [at(`${LOCAL}\\Zielona Firma`, ['EdytorPro'])]
    const other = program({ id: 'q', name: 'Kalkulator', folder: null })
    expect(paths(program({ folder: null }), [other], f)).toEqual([])
    expect(leftoversOf(program({ folder: null }), [], f, [{ name: 'Składnik', publisher: 'Zielona Firma', folder: null }])).toEqual([])
    expect(leftoversOf(program({ folder: null }), [], [at(`${LOCAL}\\Edytor Pro`)], [{ name: 'Edytor Pro', publisher: null, folder: null }])).toEqual([])
    // „Outlook” of Microsoft is not one program.
    expect(paths(program({ name: 'Outlook', publisher: 'Microsoft Corporation', folder: null }), [], [at(`${LOCAL}\\Microsoft`, ['Outlook'])])).toEqual([])
  })
  it('does not take the folder of the installation by the word of the entry alone', () => {
    expect(paths(program({ folder: 'D:\\Praca' }), [], [at('D:\\Praca'), at(`${LOCAL}\\Praca`)])).toEqual([])
    expect(paths(program({ name: 'Edytor Grafiki 4.2', folder: 'D:\\Edytor' }), [], [at('D:\\Edytor')])).toEqual(['D:\\Edytor'])
  })
  it('says that a folder with data may hold what is the person’s own', () => {
    const [folder, data] = leftoversOf(program({}), [], [at('C:\\Program Files\\EdytorPro'), at(`${ROAMING}\\Edytor Pro`)])
    // The uninstaller left it: whatever is still there, the program did not call its own.
    expect(folder!.why).toBe('Tu był zainstalowany. Mogą tu być też Twoje pliki, jeśli program trzymał je u siebie.')
    expect(data!.why).toBe('Nazywa się tak samo jak program. Mogą tu być Twoje zapisy i ustawienia.')
  })
  it('leaves what another installed program could be using', () => {
    const f = [at('C:\\Program Files\\EdytorPro'), at(`${LOCAL}\\Edytor Pro`)]
    // The same name: another edition of it is still installed.
    expect(paths(program({}), [program({ id: 'q', name: 'Edytor Pro 4', folder: 'D:\\EdytorPro' })], f)).toEqual(['C:\\Program Files\\EdytorPro'])
    expect(paths(program({}), [program({ id: 'q', name: 'Wtyczka', publisher: null, folder: 'C:\\Program Files\\EdytorPro\\Wtyczka' })], f)).toEqual([`${LOCAL}\\Edytor Pro`])
    expect(paths(program({}), [program({ id: 'q', name: 'Pakiet', publisher: null, folder: 'C:\\Program Files' })], f)).toEqual([`${LOCAL}\\Edytor Pro`])
    expect(paths(program({}), [program({ id: 'q', name: 'Pakiet', publisher: null, folder: null, executables: [`${LOCAL}\\Edytor Pro\\x.exe`] })], f)).toEqual(['C:\\Program Files\\EdytorPro'])
  })
  it('does not take one part of a series for another', () => {
    expect(paths(program({ name: 'Wyprawa 4', folder: null }), [], [at(`${LOCAL}\\Wyprawa 3`), at(`${LOCAL}\\Wyprawa`), at(`${LOCAL}\\Wyprawa4`)])).toEqual([`${LOCAL}\\Wyprawa4`])
  })
  it('says nothing about names many programs share or too short to mean one', () => {
    for (const name of ['Google', 'Steam', 'Go', 'Update', 'Java 8']) expect(paths(program({ name, folder: null, publisher: null }), [], [at(`${LOCAL}\\${name}`), at(`${LOCAL}\\Java`)]), name).toEqual([])
  })
})

describe('builtInNote', () => {
  it('knows only Microsoft’s own packages from the list', () => {
    expect(builtInNote('store:Microsoft.BingNews_8wekyb3d8bbwe')).toBe('Wiadomości.')
    expect(builtInNote('store:Microsoft.BingNews_abcdefghijklm')).toBeNull()
    expect(builtInNote('store:Microsoft.WindowsStore_8wekyb3d8bbwe')).toBeNull()
    expect(builtInNote('hklm64:Microsoft.BingNews')).toBeNull()
  })
})
