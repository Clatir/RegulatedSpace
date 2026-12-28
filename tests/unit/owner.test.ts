import { describe, expect, it } from 'vitest'
import { createOwners } from '@shared/owner'
import type { ProgramEntry } from '@shared/programs'

const program = (id: string, name: string, o: Partial<ProgramEntry> = {}): ProgramEntry => ({ id, name, publisher: null, version: null, source: 'windows', installedAt: null, folder: null, executables: [], claimedBytes: null, canUninstall: true, builtIn: false, essential: null, ...o })
const LOCAL = 'C:\\Users\\Test\\AppData\\Local'
const ROAMING = 'C:\\Users\\Test\\AppData\\Roaming'
const list = [
  program('gra', 'Gwiezdny Szlak', { source: 'steam', folder: 'D:\\Steam\\steamapps\\common\\Gwiezdny Szlak' }),
  program('steam', 'Steam', { publisher: 'Valve Corporation', folder: 'D:\\Steam' }),
  program('chat', 'Komunikator', { publisher: 'Komunikator Inc.', folder: `${LOCAL}\\Komunikator` }),
  program('chrome', 'Google Chrome', { publisher: 'Google LLC', folder: 'C:\\Program Files\\Google\\Chrome\\Application' }),
  program('kod', 'Edytor Kodu Pro', { publisher: 'Microsoft Corporation', folder: `${LOCAL}\\Programs\\Edytor`, executables: [`${LOCAL}\\Programs\\Edytor\\Kodzik.exe`] }),
  program('foto', 'Studio Foto 2026', { publisher: 'Studio Przykład', folder: 'C:\\Program Files\\Studio Przykład\\Foto 2026' }),
  program('wideo', 'Studio Wideo 2026', { publisher: 'Studio Przykład', folder: 'C:\\Program Files\\Studio Przykład\\Wideo 2026' }),
  program('store:Firma.Notatki_abc123', 'Notatki', { source: 'store' }),
  program('luzem', 'Luźne Narzędzie', { folder: 'C:\\Users\\Test\\Downloads', executables: ['C:\\Users\\Test\\Downloads\\setup.exe'] })
]
const of = createOwners(list, 'C:\\Users\\Test')
const ids = (path: string): string[] | null => of(path)?.programs.map((p) => p.id) ?? null

describe('whose a folder is', () => {
  it.each([
    ['the folder of a program', 'D:\\Steam\\steamapps\\common\\Gwiezdny Szlak', ['gra']],
    ['anything inside, the nearest program first', 'd:\\steam\\steamapps\\common\\gwiezdny szlak\\dane\\a.pak', ['gra']],
    ['what lies in the launcher itself', 'D:\\Steam\\logs', ['steam']],
    ['its data under the same name', `${ROAMING}\\Komunikator\\Cache\\Cache_Data`, ['chat']],
    ['the maker’s folder with the name of the program', `${LOCAL}\\Google\\Chrome\\User Data\\Default\\Cache`, ['chrome']],
    ['the name of its exe', `${ROAMING}\\Kodzik\\CachedData`, ['kod']],
    ['an app from the Store', `${LOCAL}\\Packages\\Firma.Notatki_abc123\\LocalCache`, ['store:Firma.Notatki_abc123']],
    ['a folder that only holds programs', 'C:\\Program Files\\Studio Przykład', ['foto', 'wideo']],
    ['one step above the program', 'C:\\Program Files\\Google', ['chrome']]
  ])('%s', (_, path, want) => expect(ids(path)).toEqual(want))

  it.each([
    ['a folder nobody claims', `${ROAMING}\\3f9ac1`],
    ['the folder of a maker with several programs', `${ROAMING}\\Studio Przykład\\Common`],
    ['a maker everyone knows', `${LOCAL}\\Microsoft\\Windows\\INetCache`],
    ['a name that only begins the same', 'D:\\Steam2\\x'],
    ['the person’s own files next to a stray installer', 'C:\\Users\\Test\\Downloads\\film.mkv'],
    ['the whole Program Files', 'C:\\Program Files'],
    ['the disk', 'D:\\'],
    ['a profile', 'C:\\Users\\Test']
  ])('nie wiadomo: %s', (_, path) => expect(ids(path)).toBeNull())

  it('says how it knows', () => {
    expect(of('D:\\Steam\\logs')!.why).toBe('Leży w folderze tego programu.')
    expect(of(`${ROAMING}\\Komunikator\\Cache`)!.why).toBe('Folder z danymi nazywa się tak jak program.')
    expect(of('C:\\Program Files\\Google')!.why).toBe('W tym folderze leży ten program.')
  })

  it('a program of this account has nothing in the profile of another one', () => {
    const other = 'C:\\Users\\obcy\\AppData\\Local'
    const mine = [program('hkcu:Komunikator', 'Komunikator', { folder: `${LOCAL}\\Komunikator` }), program('store:Firma.Notatki_abc123', 'Notatki', { source: 'store' }), program('hklm64:Edytor', 'Edytor', { folder: 'C:\\Program Files\\Edytor' })]
    const by = createOwners(mine, 'C:\\Users\\Test')
    expect(by(`${other}\\Komunikator`)).toBeNull()
    expect(by(`${other}\\Packages\\Firma.Notatki_abc123`)).toBeNull()
    expect(by(`${ROAMING}\\Komunikator`)?.programs[0]!.name).toBe('Komunikator')
    // Installed for everyone: the same program writes there for each of them.
    expect(by(`${other}\\Edytor\\Cache`)?.programs[0]!.name).toBe('Edytor')
    // Whose profile is whose is not known: no guess.
    expect(createOwners(mine, null)(`${ROAMING}\\Komunikator`)).toBeNull()
  })

  it('in a folder named after a maker of several programs only the folder of one of them says whose it is', () => {
    const inc = { publisher: 'Komunikator Inc.' }
    const by = createOwners([program('a', 'Komunikator', { ...inc, folder: 'C:\\Program Files\\Komunikator\\Komunikator' }), program('b', 'Kalendarz', { ...inc, folder: 'C:\\Program Files\\Komunikator\\Kalendarz' })], null)
    expect(by(`${ROAMING}\\Komunikator\\Kalendarz\\Cache`)?.programs.map((p) => p.id)).toEqual(['b'])
    expect(by(`${ROAMING}\\Komunikator\\Komunikator\\Cache`)?.programs.map((p) => p.id)).toEqual(['a'])
    expect(by(`${ROAMING}\\Komunikator`)).toBeNull()
    expect(by(`${ROAMING}\\Komunikator\\Cache`)).toBeNull()
  })

  it('two programs of the same name are not told apart', () => {
    const two = createOwners([program('a', 'Edytor', { folder: 'C:\\A\\Edytor' }), program('b', 'Edytor', { folder: 'C:\\B\\Edytor' })], null)
    expect(two(`${ROAMING}\\Edytor\\Cache`)).toBeNull()
  })
})
