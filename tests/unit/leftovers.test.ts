import { describe, expect, it } from 'vitest'
import { builtInNote } from '@shared/builtin'
import { CATALOG } from '@shared/catalog'
import { browserProfile, type DataRoot, type FolderAt, leftoversOf, simple } from '@shared/leftovers'
import type { ProgramEntry } from '@shared/programs'

const program = (o: Partial<ProgramEntry>): ProgramEntry => ({ id: 'p', name: 'Edytor Pro 3.1 (x64)', publisher: 'Zielona Firma Sp. z o.o.', version: '3.1', source: 'windows', installedAt: null, folder: 'C:\\Program Files\\EdytorPro', executables: [], claimedBytes: null, canUninstall: true, builtIn: false, essential: null, ...o })
const LOCAL = 'C:\\Users\\Test\\AppData\\Local'
const ROAMING = 'C:\\Users\\Test\\AppData\\Roaming'
const ROOTS: DataRoot[] = [{ path: LOCAL, whose: 'konto' }, { path: ROAMING, whose: 'konto' }, { path: 'D:\\Roaming', whose: 'konto' }, { path: 'C:\\ProgramData', whose: 'wszyscy' }]
const rootOf = (path: string): DataRoot => ROOTS.find((r) => path.startsWith(`${r.path}\\`))!
const at = (path: string, inside: string[] = []): FolderAt => ({ path, inside, ...(rootOf(path) && { root: rootOf(path) }) })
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

describe('a maker whose name many programs share (D59)', () => {
  const chrome = program({ id: 'hklm64:{A}', name: 'Google Chrome', publisher: 'Google LLC', folder: null })
  const firefox = program({ id: 'hklm64:Mozilla Firefox', name: 'Mozilla Firefox (x64 pl)', publisher: 'Mozilla', folder: 'C:\\Program Files\\Mozilla Firefox' })
  const google = at(`${LOCAL}\\Google`, ['Chrome', 'Chrome Beta', 'DriveFS', 'CrashReports'])
  const mozilla = [at(`${LOCAL}\\Mozilla`, ['Firefox', 'updates']), at(`${ROAMING}\\Mozilla`, ['Extensions', 'Firefox', 'SystemExtensionsDev'])]
  const both = [`${LOCAL}\\Mozilla\\Firefox`, `${ROAMING}\\Mozilla\\Firefox`]

  it('the folder named as the program is found, never the whole folder of the maker', () => {
    expect(paths(chrome, [], [google])).toEqual([`${LOCAL}\\Google\\Chrome`])
    expect(paths(firefox, [], mozilla)).toEqual(both)
    expect(paths(program({ name: 'Adobe Acrobat (64-bit)', publisher: 'Adobe', folder: null }), [], [at(`${ROAMING}\\Adobe`, ['Acrobat', 'Common', 'Flash Player'])])).toEqual([`${ROAMING}\\Adobe\\Acrobat`])
    for (const name of ['Google', 'Google LLC', 'Mozilla', 'Adobe']) expect(paths(program({ name, publisher: name, folder: null }), [], [google, ...mozilla, at(`${ROAMING}\\Adobe`, ['Adobe', 'Common'])]), name).toEqual([])
  })
  it('another program of the same maker does not hide it: its updater and its other programs stay installed', () => {
    const others = [program({ id: 'd', name: 'Google Drive', publisher: 'Google LLC', folder: null }), program({ id: 't', name: 'Mozilla Thunderbird (x64 pl)', publisher: 'Mozilla', folder: null })]
    const hidden = [{ name: 'Google Update Helper', publisher: 'Google LLC', folder: null }, { name: 'Mozilla Maintenance Service', publisher: 'Mozilla', folder: null }]
    expect(leftoversOf(chrome, others, [google], hidden).map((l) => l.path)).toEqual([`${LOCAL}\\Google\\Chrome`])
    expect(leftoversOf(firefox, others, mozilla, hidden).map((l) => l.path)).toEqual(both)
  })
  it('never Microsoft', () => {
    for (const name of ['Microsoft Edge', 'Outlook', 'Microsoft Teams']) expect(paths(program({ name, publisher: 'Microsoft Corporation', folder: null }), [], [at(`${LOCAL}\\Microsoft`, ['Edge', 'Outlook', 'Teams', 'Windows'])]), name).toEqual([])
  })
  it('what a program that is still installed uses stays out of it', () => {
    const beta = program({ id: 'b', name: 'Google Chrome Beta', publisher: 'Google LLC', folder: null })
    // Each of these two has a folder of its own.
    expect(paths(chrome, [beta], [google])).toEqual([`${LOCAL}\\Google\\Chrome`])
    expect(paths(beta, [chrome], [google])).toEqual([`${LOCAL}\\Google\\Chrome Beta`])
    // Installed for everyone and for this account as well: one profile of both.
    expect(paths(chrome, [{ ...chrome, id: 'hkcu:Google Chrome' }], [google])).toEqual([])
    expect(leftoversOf(chrome, [], [google], [{ name: 'Google Chrome', publisher: 'Google LLC', folder: null }])).toEqual([])
    // Under whatever name: something installed works from inside.
    expect(paths(chrome, [program({ id: 'x', name: 'Wtyczka', publisher: null, folder: `${LOCAL}\\Google\\Chrome\\Application` })], [google])).toEqual([])
    const acrobat = (name: string, id = 'p') => program({ id, name, publisher: 'Adobe', folder: null })
    const adobe = [at(`${ROAMING}\\Adobe`, ['Acrobat', 'Adobe Photoshop 2026'])]
    expect(paths(acrobat('Adobe Acrobat'), [acrobat('Adobe Acrobat Reader', 'r')], adobe)).toEqual([])
    expect(paths(acrobat('Adobe Photoshop 2026'), [acrobat('Adobe Acrobat Reader', 'r')], adobe)).toEqual([`${ROAMING}\\Adobe\\Adobe Photoshop 2026`])
  })
  it('every edition of Firefox keeps its profile in the same folder', () => {
    const edition = (name: string) => program({ id: name, name, publisher: 'Mozilla', folder: `C:\\Program Files\\${name}` })
    for (const name of ['Mozilla Firefox ESR (x64 pl)', 'Mozilla Firefox 140.5.0 ESR (x64 pl)', 'Firefox Developer Edition (x64 pl)', 'Nightly (x64 pl)', 'Firefox Nightly (x64 pl)']) {
      expect(paths(edition(name), [], mozilla), name).toEqual(both)
      expect(paths(firefox, [edition(name)], mozilla), name).toEqual([])
      expect(paths(edition(name), [firefox], mozilla), name).toEqual([])
    }
  })
  it('what other accounts of this computer may use as well is not told apart, so it is not proposed', () => {
    const data = [at('C:\\ProgramData\\Adobe', ['Acrobat'])]
    const acrobat = program({ id: 'hklm64:{B}', name: 'Adobe Acrobat', publisher: 'Adobe', folder: null })
    expect(paths(acrobat, [], data)).toEqual(['C:\\ProgramData\\Adobe\\Acrobat'])
    // Installed for this account alone: another one may have a copy of its own, and Windows does not list it.
    for (const id of ['hkcu:{B}', 'store:Adobe.Acrobat_abc']) expect(paths({ ...acrobat, id }, [], data), id).toEqual([])
  })
  it('a name that holds the name of the folder protects it, whoever its maker is said to be', () => {
    const roaming = [at(`${ROAMING}\\Adobe`, ['Acrobat', 'Lightroom'])]
    const of = (name: string, publisher: string | null = 'Adobe') => program({ id: name, name, publisher, folder: null })
    for (const [gone, stays] of [
      [of('Adobe Acrobat (64-bit)'), of('Adobe Acrobat Reader DC', 'Adobe Systems Incorporated')],
      [of('Adobe Acrobat (64-bit)'), of('Adobe Acrobat Reader DC', null)],
      [of('Adobe Lightroom'), of('Adobe Photoshop Lightroom Classic CC', 'Adobe Systems Incorporated')]
    ] as const) {
      expect(paths(gone, [], roaming), gone.name).toHaveLength(1)
      expect(paths(gone, [stays], roaming), stays.name).toEqual([])
      expect(leftoversOf(gone, [], roaming, [{ name: stays.name, publisher: stays.publisher, folder: null }]), stays.name).toEqual([])
    }
  })
  it('only from where a word begins: a name inside somebody else’s word is no sign of anything', () => {
    const of = (name: string, publisher: string | null = null) => program({ id: name, name, publisher, folder: null })
    const named = (gone: string, other: ReturnType<typeof of>) => paths(of(gone), [other], [at(`${ROAMING}\\${gone}`)]).length
    for (const [gone, other] of [['Plex', 'Perplexity'], ['Unity', 'Visual Studio Community 2022'], ['Rust', 'Trust Manager']] as const) {
      expect(named(gone, of(other)), other).toBe(1)
      expect(named(gone, of('Kalkulator', other)), `wydawca ${other}`).toBe(1)
    }
    for (const [gone, other] of [['Acrobat', 'Adobe Acrobat Reader DC'], ['Signal', 'SignalRgb'], ['Edytor Pro', 'Nowy Edytor-Pro 2'], ['Unity', 'MyUnityTools']] as const) expect(named(gone, of(other)), other).toBe(0)
    expect(named('Signal', of('Kalkulator', 'The Signal Company'))).toBe(0)
    // The folder of an installation is a name as well.
    expect(named('Unity', { ...of('Kalkulator'), folder: 'D:\\Gry\\Nowa Unity\\' })).toBe(0)
  })
  it('the same holds for the other ways a folder is found by its name', () => {
    const gone = program({ folder: null })
    const other = (name: string, publisher: string | null) => program({ id: 'q', name, publisher, folder: null })
    // Named as the program.
    expect(paths(gone, [other('Nowy Edytor Pro dla szkół', null)], [at(`${ROAMING}\\Edytor Pro`)])).toEqual([])
    // In the folder of its maker, which another program writes differently or only has in its name.
    const made = [at(`${ROAMING}\\Zielona Firma`, ['EdytorPro'])]
    expect(paths(gone, [], made)).toHaveLength(1)
    for (const left of [other('Kalkulator', 'Zielona Firma Systems'), other('Kalkulator', 'Zielona'), other('Zielona Firma Kalkulator', null)]) expect(paths(gone, [left], made), `${left.name} ${left.publisher}`).toEqual([])
    // The profile of a browser is known and not guessed: what only has the name of the browser does not use it.
    expect(paths(chrome, [other('Chrome Remote Desktop Host', 'Google LLC')], [google])).toHaveLength(1)
  })
  it('of a program of one account it says that a folder of everyone may be somebody else’s, and still shows it', () => {
    const shared = [at('C:\\ProgramData\\Edytor Pro'), at('C:\\ProgramData\\Zielona Firma', ['EdytorPro']), at(`${LOCAL}\\Edytor Pro`)]
    const why = (id: string): string[] => leftoversOf(program({ id, folder: null }), [], shared).map((l) => l.why)
    const doubt = 'Mogą z tego korzystać inne konta tego komputera.'
    for (const id of ['hkcu:Edytor', 'store:Edytor_abc']) expect(why(id).map((w) => w.includes(doubt)), id).toEqual([true, true, false])
    expect(why('hklm64:Edytor').map((w) => w.includes(doubt))).toEqual([false, false, false])
  })
})

describe('the profile of a browser', () => {
  const browser = (name: string, publisher: string | null, folder: string | null = null) => program({ name, publisher, folder })
  it.each([
    [browser('Google Chrome', 'Google LLC'), `${LOCAL}\\Google`, 'Chrome'],
    [browser('Google Chrome Beta', 'Google LLC'), `${LOCAL}\\Google`, 'Chrome Beta'],
    [browser('Mozilla Firefox (x64 pl)', 'Mozilla'), `${ROAMING}\\Mozilla`, 'Firefox'],
    [browser('Brave', 'Brave Software Inc'), `${LOCAL}\\BraveSoftware`, 'Brave-Browser'],
    [browser('Opera Stable 129.0.5823.15', 'Opera Software'), `${ROAMING}\\Opera Software`, 'Opera Stable'],
    [browser('Opera GX Stable 129.0.5823.15', 'Opera Software'), `${LOCAL}\\Opera Software`, 'Opera GX Stable']
  ])('$name', (gone, maker, folder) => {
    expect(leftoversOf(gone, [], [at(maker, ['Inny', folder])])).toEqual([{ path: `${maker}\\${folder}`, why: expect.stringContaining('przeglądark'), personal: 'przegladarka' }])
    expect(leftoversOf(gone, [{ ...gone, id: 'q' }], [at(maker, ['Inny', folder])])).toEqual([])
  })
  it.each([
    ['Google Chrome Canary', 'Google LLC', `${LOCAL}\\Google`, 'Chrome SxS'],
    ['Opera developer 131.0.5846.0', 'Opera Software', `${ROAMING}\\Opera Software`, 'Opera Developer']
  ])('%s', (name, publisher, maker, folder) => {
    const gone = browser(name, publisher)
    const folders = [at(maker, ['Chrome', 'Opera Stable', folder])]
    expect(leftoversOf(gone, [], folders)).toMatchObject([{ path: `${maker}\\${folder}`, personal: 'przegladarka' }])
    expect(leftoversOf(gone, [{ ...gone, id: 'q' }], folders)).toEqual([])
  })
  it('is known by the root it lies in: Windows lets a person move AppData to another disk', () => {
    const firefox = browser('Mozilla Firefox (x64 pl)', 'Mozilla')
    expect(leftoversOf(firefox, [], [at('D:\\Roaming\\Mozilla', ['Firefox'])])).toMatchObject([{ path: 'D:\\Roaming\\Mozilla\\Firefox', personal: 'przegladarka' }])
    expect(leftoversOf(program({ folder: null }), [], [at('D:\\Roaming\\Edytor Pro')])[0]!.why).toContain('Mogą tu być Twoje zapisy i ustawienia.')
    // A folder with such words in its path that is none of those roots.
    expect(leftoversOf(program({ folder: 'D:\\AppData\\Local\\EdytorPro' }), [], [at('D:\\AppData\\Local\\EdytorPro')])[0]!.why).toContain('jeśli program trzymał je u siebie')
  })
  it('Vivaldi has no folder of a maker around it', () => {
    expect(leftoversOf(browser('Vivaldi', 'Vivaldi Technologies AS', `${LOCAL}\\Vivaldi`), [], [at(`${LOCAL}\\Vivaldi`), at(`${LOCAL}\\Vivaldi`, ['Application', 'User Data'])])).toEqual([{ path: `${LOCAL}\\Vivaldi`, why: expect.any(String), personal: 'przegladarka' }])
  })
  it('is not what only bears a like name', () => {
    for (const p of [browser('Chrome', 'Zielona Firma'), browser('Google Chrome', null), browser('Brave', 'Gry Brave')]) expect(leftoversOf(p, [], [at(`${LOCAL}\\Google`, ['Chrome']), at(`${LOCAL}\\BraveSoftware`, ['Brave-Browser'])]), p.name).toEqual([])
    const [acrobat] = leftoversOf(browser('Adobe Acrobat', 'Adobe'), [], [at(`${ROAMING}\\Adobe`, ['Acrobat'])])
    expect(acrobat).not.toHaveProperty('personal')
    // The installation, not the profile.
    expect(leftoversOf(browser('Mozilla Firefox (x64 pl)', 'Mozilla', 'C:\\Program Files\\Mozilla Firefox'), [], [at('C:\\Program Files\\Mozilla Firefox')])[0]).not.toHaveProperty('personal')
  })
  it('knows every browser whose files „Czyszczenie” knows', () => {
    const places = CATALOG.filter((c) => c.family === 'Przeglądarki').flatMap((c) => c.places)
    expect(places.length).toBeGreaterThan(10)
    for (const p of places) expect(browserProfile(p.replace('%LOCALAPPDATA%', LOCAL).replace('%APPDATA%', ROAMING).replace('\\Opera Software\\*', '\\Opera Software\\Opera Stable').split('\\').slice(0, 7).join('\\'), rootOf(p.replace('%LOCALAPPDATA%', LOCAL).replace('%APPDATA%', ROAMING))), p).toBe(true)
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
