/** What a network disk never gives to the quarantine, and what lies beside a thing there (helper/src/Common/NetRules.cs, NetMeta.cs). */
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SERVER_BINS, SERVER_DATA, serverWords } from '../../src/shared/net'
import { able, Tool } from './quarantine-tool'

let tool: Tool
beforeAll(() => {
  if (able) tool = new Tool()
}, 180_000)
afterAll(() => tool?.remove())

const LETTERS = { N: '\\\\serwer\\dane', P: '\\\\serwer\\dane\\projekty', W: '\\\\komputer\\C$', T: '\\\\komputer\\C$\\Windows\\Temp', U: '\\\\komputer\\Users', H: '\\\\komputer\\anna', Q: '' }
type Ask = Record<string, unknown>
const why = (path: string, more: Ask = {}): string | null => tool.ask({ of: 'netreason', path, letters: LETTERS, ...more })[0]!.why as string | null
const WINDOWS = ['Windows\\System32']

describe.skipIf(!able)('the rules of a network disk', () => {
  it('lets the ordinary files of a server go, whatever its folders are called', () => {
    for (const path of ['N:\\Filmy\\a.mkv', 'N:\\Zdjęcia', '\\\\serwer\\dane\\Filmy', 'P:\\stary.zip', 'Q:\\x', 'N:\\Users\\Test\\plik.txt', 'N:\\kopia\\Windows\\win.ini']) expect(why(path), path).toBeNull()
  })

  it('keeps the root, the quarantine and what belongs to the system in the root of any disk', () => {
    expect(why('N:\\')).toMatch(/korzenia dysku/)
    expect(why('\\\\serwer\\dane')).toMatch(/korzenia dysku/)
    for (const path of ['N:\\Recovery\\x', 'P:\\Boot', 'N:\\$RegulatedSpace.Quarantine', 'N:\\$RegulatedSpace.Quarantine.siec\\x']) expect(why(path), path).toMatch(/systemu|rozruchu/)
    // The one of the server's own disk, and the one of its shares.
    for (const name of ['$RegulatedSpace.Quarantine', '$RegulatedSpace.Quarantine.siec', '$RegulatedSpace.Quarantine.siec Test']) expect(why(`N:\\projekty\\${name}\\x`), name).toMatch(/kwarantanna/i)
  })

  it('keeps the bins and snapshots a server leads by itself, at any depth', () => {
    const listed = /ServerBins = \{(.*?)\};[\s\S]*?ServerData =\s*\{([\s\S]*?)\};/.exec(readFileSync('helper/src/Common/NetRules.cs', 'utf8'))!.slice(1, 3)
    const names = listed.map((t) => [...t.matchAll(/"([^"]+)"/g)].map((m) => m[1]!.toLowerCase()).sort())
    // One list in two languages: the window says why before the agent refuses.
    expect(names).toEqual([[...SERVER_BINS].sort(), [...SERVER_DATA].sort()])
    for (const name of [...names.flat(), '.Trash-1000', '#RECYCLE'])
      for (const path of [`N:\\${name}`, `N:\\Filmy\\${name}\\a`]) {
        expect(why(path), path).toBe(serverWords(path))
        expect(why(path), path).toMatch(/serwera, który udostępnia/)
      }
    expect(why('N:\\recycle\\x')).toBeNull()
  })

  it('knows a shared disk with Windows and keeps its folders like those of this computer', () => {
    const w = (path: string, more: Ask = {}): string | null => why(path, { root: WINDOWS, ...more })
    expect(w('W:\\Windows\\System32\\x.dll')).toMatch(/systemu|Windowsa/)
    expect(w('W:\\Program Files')).toMatch(/w całości/)
    expect(w('W:\\Users')).toBe('Folder „W:\\Users” jest potrzebny Windowsowi i programom w całości. Wybierz coś w środku.')
    expect(w('W:\\Users\\Obcy\\plik.txt')).toMatch(/innego konta/)
    expect(w('W:\\Users\\Test\\AppData')).toMatch(/w całości/)
    expect(w('W:\\Users\\Test\\Downloads\\a.zip')).toBeNull()
    expect(w('W:\\pagefile.sys')).toMatch(/systemu/)
    expect(w('W:\\Program Files\\WindowsApps\\x')).toMatch(/Sklepu/)
    expect(w('W:\\Program Files\\Gra\\gra.exe')).toMatch(/na tamtym komputerze/)
    expect(w('W:\\Dane\\a.zip')).toBeNull()
  })

  it('knows a share that is only a part of such a disk', () => {
    const users = ['Public', 'Default\\AppData']
    expect(why('U:\\Obcy\\plik.txt', { root: users })).toMatch(/innego konta/)
    expect(why('U:\\Test', { root: users })).toBe('Folder „U:\\Test” jest potrzebny Windowsowi i programom w całości. Wybierz coś w środku.')
    expect(why('U:\\Test\\Downloads\\a.zip', { root: users })).toBeNull()
    expect(why('H:\\AppData\\Roaming\\Microsoft\\Protect\\x', { root: ['NTUSER.DAT', 'AppData'] })).toMatch(/klucze i hasła/)
    expect(why('H:\\NTUSER.DAT', { root: ['NTUSER.DAT', 'AppData'] })).toMatch(/ustawienia Twojego konta/)
    expect(why('\\\\komputer\\ADMIN$\\explorer.exe', { root: [] })).toMatch(/Windowsa/)
    expect(why('\\\\komputer\\Programy\\Gra', { root: ['Common Files', 'Windows NT'] })).toMatch(/na tamtym komputerze/)
    expect(why('\\\\komputer\\Programy\\Common Files', { root: ['Common Files', 'Windows NT'] })).toMatch(/w całości/)
    expect(why('\\\\komputer\\wspólne\\Microsoft\\x', { root: ['Microsoft\\Windows', 'Package Cache'] })).toMatch(/ProgramData/)
  })

  it('looks at the shared folder, when the letter stands for a folder deep in it', () => {
    expect(why('T:\\stary.tmp', { root: [], share: WINDOWS })).toBeNull()
    expect(why('T:\\x', { root: [], share: WINDOWS, keep: ['\\\\komputer\\C$\\Windows'] })).toMatch(/nie ruszać/)
    const deep = { letters: { S: '\\\\komputer\\C$\\Windows' }, share: WINDOWS, root: ['System32\\ntdll.dll'] }
    expect(why('S:\\explorer.exe', deep)).toMatch(/Windowsa/)
    // Nobody may look into the share itself: the folder tells.
    expect(why('S:\\explorer.exe', { letters: deep.letters, root: deep.root })).toMatch(/Windowsa/)
  })

  it('keeps „nie ruszać”, whichever name the place was given by', () => {
    for (const keep of ['N:\\projekty\\ważne', '\\\\SERWER\\dane\\projekty\\ważne', 'P:\\ważne']) {
      for (const path of ['N:\\projekty\\ważne\\a.txt', 'P:\\ważne\\a.txt', 'N:\\projekty', '\\\\serwer\\dane\\projekty\\ważne']) expect(why(path, { keep: [keep], share: [] }), `${keep} ${path}`).toBe(`To miejsce jest oznaczone „nie ruszać” albo należy do kodu: ${keep}`)
      expect(why('N:\\inne', { keep: [keep] })).toBeNull()
    }
    // On a share of this computer the mark was put on its ordinary path, and that is the one a person knows.
    expect(why('N:\\projekty\\ważne\\a.txt', { keep: ['\\\\serwer\\dane\\projekty\\ważne|D:\\projekty\\ważne'] })).toBe('To miejsce jest oznaczone „nie ruszać” albo należy do kodu: D:\\projekty\\ważne')
    // The whole share is marked, and the letter stands for a folder in it.
    expect(why('P:\\x', { keep: ['\\\\serwer\\dane'], share: [] })).toMatch(/nie ruszać/)
  })

  it('knows the programs, services and clouds of this computer that lie there', () => {
    expect(why('N:\\Gry\\Gra\\gra.exe', { programs: ['N:\\Gry\\Gra|Gra'] })).toMatch(/zainstalowanego programu „Gra”/)
    expect(why('N:\\Gry', { programs: ['\\\\serwer\\dane\\Gry\\Gra|Gra'] })).toMatch(/zainstalowany program „Gra”/)
    expect(why('N:\\narzędzia\\a.exe', { running: ['\\\\serwer\\dane\\narzędzia\\a.exe|a.exe'] })).toMatch(/działa teraz program „a.exe”/)
    expect(why('N:\\usługa\\u.exe', { services: ['N:\\usługa\\u.exe|Usługa'] })).toMatch(/usługa albo sterownik „Usługa”/)
    expect(why('N:\\chmura\\x', { synced: ['P:\\', 'N:\\chmura'] })).toMatch(/synchronizowany/)
    expect(why('P:\\Dropbox\\x', { share: [] })).toMatch(/synchronizowany/)
  })

  it('keeps the documents of this account that lie on the server, and lets go what is in them', () => {
    const home = { whole: ['\\\\serwer\\dane\\anna\\Dokumenty'] }
    expect(why('N:\\anna\\Dokumenty', home)).toMatch(/oczekują folderu/)
    expect(why('N:\\anna', home)).toMatch(/oczekują folderu/)
    expect(why('N:\\anna\\Dokumenty\\stare.docx', home)).toBeNull()
  })

  it('asks less of a thing that comes back', () => {
    expect(why('N:\\Dropbox\\x', { back: true })).toBeNull()
    expect(why('W:\\Windows\\x', { back: true, root: WINDOWS })).toMatch(/Windowsa/)
    expect(why('N:\\#recycle\\x', { back: true })).toMatch(/Kosz serwera/)
  })

  it('knows a repository and a folder in step with others by what lies in it', () => {
    const above = (...names: string[]): unknown => tool.ask({ of: 'netabove', names })[0]!.why
    expect(above('src', '.git')).toMatch(/repozytorium/)
    expect(above('HEAD', 'objects', 'refs', 'config')).toMatch(/repozytorium/)
    expect(above('HEAD', 'objects')).toBeNull()
    expect(above('.stfolder')).toMatch(/synchronizowany/)
  })
})

const META = { format: 1, owner: 'S-1-5-21-1-2-3-1001', rel: 'Filmy\\a.mkv', share: '\\\\serwer\\dane', movedAt: 1_700_000_000_000, reason: 'Duplikat', files: 1, bytes: 4096, stamp: 'a'.repeat(48), content: 'b'.repeat(48), newest: 13_350_000_000_000, dir: false }
const meta = (change: Ask, now = 0): Record<string, unknown> => tool.ask({ of: 'netmeta', json: JSON.stringify({ ...META, ...change }), now })[0]!

describe.skipIf(!able)('the description beside a thing on a network disk', () => {
  it('is read back as it was written', () => {
    expect(JSON.parse(meta({}).json as string)).toEqual(META)
    expect(JSON.parse(meta({ shared: true, rel: 'koniec.\\spacja \\ą\ud83d\ude00' }).json as string)).toEqual({ ...META, shared: true, rel: 'koniec.\\spacja \\ą\ud83d\ude00' })
    expect(meta({}, META.movedAt + 14 * 86_400_000 - 1).expired).toBe(false)
    expect(meta({}, META.movedAt + 14 * 86_400_000)).toMatchObject({ expired: true, name: 'a.mkv' })
  })

  it('is refused when anything in it is not what the agent writes', () => {
    const bad: Ask[] = [
      { format: 2 }, { format: undefined }, { owner: 'anna' }, { owner: 'S-1-5-21-x' }, { owner: null }, { rel: '' }, { rel: '..\\x' }, { rel: 'a\\..\\b' }, { rel: '\\a' }, { rel: 'a\\' }, { rel: 'a:b' }, { rel: 'C:\\x' }, { rel: 5 }, { share: null },
      { movedAt: -1 }, { movedAt: '5' }, { files: 1.5 }, { bytes: null }, { stamp: 'A'.repeat(48) }, { stamp: 'a' }, { content: null }, { newest: -1 }, { newest: undefined }, { dir: 'nie' }, { dir: undefined }, { shared: 1 }, { reason: null }, { reason: 'x'.repeat(1001) }
    ]
    for (const b of bad) expect(meta(b).error, JSON.stringify(b)).toMatch(/^meta\.json: /)
  })
})

describe.skipIf(!able)('what a consent is about', () => {
  const proof = (...stamps: string[]): unknown => tool.ask({ of: 'proof', stamps })[0]
  it('is the same for the same things in any order, and another when a thing changed, came or went', () => {
    expect(proof('1|aa', '2|bb')).toEqual(proof('2|bb', '1|aa'))
    expect(proof('1|aa', '2|bb')).toMatchObject({ valid: true })
    for (const other of [['1|aa'], ['1|aa', '2|bc'], ['1|bb', '2|aa'], ['1|aa', '2|bb', '3|cc']]) expect(proof('1|aa', '2|bb')).not.toEqual(proof(...other))
  })
})
