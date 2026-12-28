/** What may go to the quarantine, how its description is read back, and what a cut-off leaves (docs/kontrakty.md 6). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { segmentsOf } from '@scan/catalog'
import { CATALOG } from '@shared/catalog'
import { counted, formatSize } from '@shared/format'
import { able, Tool, type Answer } from './quarantine-tool'

let tool: Tool
beforeAll(() => {
  if (able) tool = new Tool()
}, 180_000)
afterAll(() => tool?.remove())

type Facts = { synced?: string[]; programs?: string[]; services?: string[]; running?: string[]; noProfile?: boolean }

/** The answers of the guard: the sentence of the refusal, or null. */
const reasons = (paths: string[], facts: Facts = {}, keep: string[] = []): (string | null)[] => tool.ask(...paths.map((path) => ({ of: 'reason', path, facts, keep }))).map((a) => a.why as string | null)
const refused = (paths: string[], facts?: Facts, keep?: string[]): void => {
  const why = reasons(paths, facts, keep)
  expect(paths.filter((_, i) => !why[i]), 'przeszły').toEqual([])
}
const allowed = (paths: string[], facts?: Facts, keep?: string[]): void => {
  expect(reasons(paths, facts, keep).map((w, i) => w && `${paths[i]}: ${w}`).filter(Boolean)).toEqual([])
}
const home = 'C:\\Users\\Test'
const PLACES = { LOCALAPPDATA: `${home}\\AppData\\Local`, APPDATA: `${home}\\AppData\\Roaming`, USERPROFILE: home, PROGRAMDATA: 'C:\\ProgramData', WINDIR: 'C:\\Windows', sid: null }

describe.skipIf(!able)('guard of the quarantine', () => {
  it('never lets go of a disk, Windows, what it starts from and what belongs to the system', () => {
    refused(['C:\\', 'D:\\', 'C:\\Windows', 'C:\\WINDOWS\\System32\\x', 'c:\\windows.old\\x', 'C:\\System Volume Information', 'D:\\System Volume Information\\x', 'C:\\$Recycle.Bin', 'D:\\$RECYCLE.BIN\\S-1-5-21\\$R1.txt',
      'C:\\$WinREAgent', 'C:\\Boot', 'C:\\EFI\\x', 'C:\\Recovery', 'C:\\bootmgr', 'C:\\pagefile.sys', 'C:\\hiberfil.sys', 'C:\\swapfile.sys', 'C:\\Config.Msi\\x', 'C:\\Documents and Settings', 'D:\\WindowsApps\\x', 'C:\\PerfLogs', 'D:\\$Extend\\x'])
    allowed(['D:\\Dane\\Windows\\x', 'C:\\Windowsy\\x', 'C:\\Gry\\Boot\\x'])
  })

  it('lets the places of the cleaning catalog through both guards, there and back, and nothing beside them', () => {
    const catalog = CATALOG.filter((c) => c.how === 'kwarantanna').flatMap((c) => c.places).map((p) => `C:\\${segmentsOf(p, PLACES, 'C:\\')!.map((s) => s.replaceAll('*', 'x')).join('\\')}`)
    expect(catalog).toEqual(expect.arrayContaining(['C:\\Windows\\Temp\\x', 'C:\\Windows\\MEMORY.DMP', 'C:\\ProgramData\\Microsoft\\Windows\\WER\\ReportQueue\\x']))
    const guards = (path: string): (string | null)[] => tool.ask({ of: 'guard', path }, { of: 'reason', path, facts: {}, keep: [] }, { of: 'system', path, facts: {} }).map((a) => a.why as string | null)
    for (const path of [...catalog, 'c:\\windows\\temp\\Folder\\x.tmp']) expect(guards(path), path).toEqual([null, null, null])
    const beside = ['C:\\Windows\\Temp', 'C:\\Windows\\Tempo\\x', 'C:\\Windows\\x', 'C:\\Windows\\SoftwareDistribution\\Download', 'C:\\Windows\\SoftwareDistribution\\DataStore\\x', 'C:\\Windows\\Logs\\x', 'C:\\Windows\\Logs\\CBS', 'C:\\Windows\\Logs\\CBS2\\x',
      'C:\\Windows\\MEMORY.DMP\\x', 'C:\\Windows\\MEMORY.DMP2', 'C:\\Windows\\Minidump', 'C:\\Windows\\WinSxS\\x', 'D:\\Windows\\Temp\\x']
    for (const path of beside) for (const why of guards(path).slice(1)) expect(why, path).toBeTruthy()
    for (const path of beside.slice(0, -1)) expect(guards(path)[0], path).toBeTruthy()
    // The first guard never knew the data of Windows in ProgramData, so here the second one decides.
    const wer = 'C:\\ProgramData\\Microsoft\\Windows\\WER'
    for (const path of [wer, `${wer}\\ReportQueue`, `${wer}\\ReportArchive`, `${wer}\\Temp\\x`, `${wer}\\ReportQueue2\\x`, 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\x']) for (const why of guards(path).slice(1)) expect(why, path).toBeTruthy()
  })

  it('still asks who uses a thing in those places', () => {
    refused(['C:\\Windows\\Temp\\Instalator'], { running: ['C:\\Windows\\Temp\\Instalator\\setup.exe|setup.exe'] })
    refused(['C:\\Windows\\Temp\\Sterownik'], { services: ['C:\\Windows\\Temp\\Sterownik\\x.sys|Sterownik'] })
    refused(['C:\\Windows\\Temp\\Mój'], {}, ['C:\\Windows\\Temp\\Mój'])
  })

  it('keeps the folders Windows needs whole, but not what is inside', () => {
    refused(['C:\\Program Files', 'C:\\Program Files (x86)', 'C:\\ProgramData', 'C:\\Users', 'D:\\Users', 'D:\\Program Files', 'C:\\Users\\Public', home, `${home}\\AppData`, `${home}\\AppData\\Local`, `${home}\\AppData\\Roaming`, `${home}\\AppData\\LocalLow`,
      `${home}\\AppData\\Local\\Temp`, `${home}\\AppData\\Local\\Packages`, `${home}\\Desktop`, `${home}\\Documents`, `${home}\\downloads`, `${home}\\NTUSER.DAT`, `${home}\\ntuser.ini`])
    allowed(['C:\\Program Files\\Stary program', 'C:\\ProgramData\\Stary program', `${home}\\AppData\\Local\\Temp\\x.tmp`, `${home}\\AppData\\Local\\Program\\Cache`, `${home}\\Desktop\\x`, `${home}\\Downloads\\x.iso`, 'C:\\Users\\Public\\x', 'D:\\Users\\x', 'D:\\Gry'])
    refused(['C:\\inetpub', 'C:\\Program Files\\Common Files', 'C:\\Program Files (x86)\\Common Files', 'C:\\Program Files\\Windows NT', 'C:\\Program Files\\dotnet', ...['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos', 'Libraries'].map((d) => `C:\\Users\\Public\\${d}`)])
    allowed(['C:\\inetpub\\logs', 'C:\\Program Files\\Common Files\\Stary dostawca', 'C:\\Program Files\\dotnet\\sdk\\3.1.100', 'C:\\Users\\Public\\Documents\\x'])
  })

  it('never takes the keys and passwords of the account', () => {
    for (const d of ['Roaming\\Microsoft\\Protect', 'Roaming\\Microsoft\\Crypto', 'Roaming\\Microsoft\\Credentials', 'Roaming\\Microsoft\\Vault', 'Local\\Microsoft\\Credentials', 'Local\\Microsoft\\Vault'])
      for (const p of [d, `${d}\\S-1-5-21\\x`]) expect(reasons([`${home}\\AppData\\${p}`])[0], p).toMatch(/klucze i hasła/)
    allowed([`${home}\\AppData\\Roaming\\Microsoft\\Protector`, `${home}\\AppData\\Local\\Microsoft\\Inne\\Vault`])
  })

  it('keeps the program itself, the quarantine and the protected programs', () => {
    refused(['C:\\Program Files\\RegulatedSpace', 'C:\\ProgramData\\RegulatedSpace\\journal\\operations.jsonl', 'D:\\$RegulatedSpace.Quarantine', 'D:\\x\\$RegulatedSpace.Quarantine Test\\0\\item', 'C:\\Program Files\\Riot Vanguard', 'C:\\Program Files\\Riot Vanguard\\x.log',
      'C:\\Program Files\\Tailscale\\x', 'C:\\Program Files\\Windows Defender', 'C:\\ProgramData\\Microsoft', 'C:\\ProgramData\\Microsoft\\x\\y', 'C:\\ProgramData\\Package Cache\\x', 'C:\\Program Files\\WindowsApps\\App', `${home}\\AppData\\Local\\Microsoft\\WindowsApps\\x.exe`,
      `${home}\\AppData\\Local\\Packages\\Aplikacja_1`])
    allowed([`${home}\\AppData\\Local\\Packages\\Aplikacja_1\\LocalCache\\x`])
  })

  it('keeps the folders of other accounts, also those it does not know', () => {
    refused(['C:\\Users\\Obcy', 'C:\\Users\\Obcy\\x', 'C:\\Users\\Ktos\\x', 'C:\\Users\\Default\\x', 'D:\\Profil trzeciego\\x', 'D:\\Profil trzeciego'])
    refused([`${home}\\Downloads\\x`], { noProfile: true })
    allowed(['C:\\Users\\Public\\Gra\\x'], { noProfile: true })
  })

  it('keeps folders in step with a cloud and those above them', () => {
    const synced = [`${home}\\Firma - Dokumenty`, 'D:\\Chmura\\Moja']
    refused([`${home}\\OneDrive`, `${home}\\OneDrive\\x`, `${home}\\OneDrive - Firma\\x`, `${home}\\Dropbox\\a\\b`, 'D:\\Google Drive\\x', `${home}\\iCloudDrive\\x`, ...synced, `${synced[0]}\\x`, 'D:\\Chmura', 'D:\\chmura\\moja\\x'], { synced })
    // Google's own folder has a name nobody else uses, so it is looked for everywhere; the common names only where they are put.
    refused([`${home}\\My Drive`, `${home}\\Mój dysk\\x`, 'D:\\Dane\\Google\\my drive\\a\\b', 'E:\\Mój dysk', `${home}\\Documents\\Dropbox`, `${home}\\Documents\\Dropbox\\x`, `${home}\\Documents\\OneDrive - Firma\\x`])
    allowed([`${home}\\Documents\\Kopie\\Box`, `${home}\\Documents\\Sync\\x`, 'D:\\Dane\\Mój dysk twardy'])
    allowed(['D:\\Chmura\\Inna', `${home}\\Downloads\\OneDrive`, `${home}\\AppData\\Local\\Dropbox\\logs`, 'D:\\Kopie\\Dropbox\\x'], { synced })
  })

  it('keeps installed programs, but not what they make again', () => {
    const programs = ['C:\\Program Files\\Edytor|Edytor', 'D:\\Gry\\Zamek|Zamek', `${home}\\AppData\\Local\\Programs\\Notatnik|Notatnik`]
    refused(['C:\\Program Files\\Edytor', 'C:\\program files\\edytor\\bin', 'D:\\Gry', 'D:\\Gry\\Zamek\\dane\\x', `${home}\\AppData\\Local\\Programs\\Notatnik\\x.dll`], { programs })
    allowed(['C:\\Program Files\\Edytor 2', 'D:\\Gry\\Inna', 'C:\\Program Files\\Edytor\\cache\\x', 'D:\\Gry\\Zamek\\ShaderCache', 'C:\\Program Files\\Edytor\\logs\\1.log', 'D:\\Gry\\Zamek\\Saved\\Logs\\1.log'], { programs })
    // Deeper it may be a part of the program that only has such a name.
    refused(['C:\\Program Files\\Edytor\\resources\\app\\cache', 'C:\\Program Files\\Edytor\\lib\\node_modules\\log\\index.js'], { programs })
  })

  it('does not take a whole disk or the desktop for a program because a careless installer said so', () => {
    const programs = ['C:\\|Byle jaki', `${home}\\Desktop|Z pulpitu`, `${home}|Z profilu`, 'C:\\Program Files|Za szeroki', 'C:\\Users|Jeszcze szerszy']
    allowed(['C:\\Gry\\x', `${home}\\Desktop\\x`, `${home}\\Downloads\\x`, 'C:\\Program Files\\Stary\\x'], { programs })
  })

  it('keeps the files of services and of programs that run', () => {
    const services = ['D:\\Narzędzia\\Serwer\\bin\\serwer.exe|Serwer', 'D:\\sam.sys|Sterownik']
    refused(['D:\\Narzędzia', 'D:\\Narzędzia\\Serwer', 'D:\\Narzędzia\\Serwer\\bin', 'D:\\Narzędzia\\Serwer\\bin\\inny.dll', 'D:\\sam.sys'], { services })
    allowed(['D:\\Narzędzia\\Serwer\\bin\\logs\\1.log', 'D:\\Narzędzia\\Serwer\\dane', 'D:\\inny.txt'], { services })
    const running = ['D:\\Przenośne\\Program\\p.exe|p.exe']
    refused(['D:\\Przenośne', 'D:\\Przenośne\\Program', 'D:\\Przenośne\\Program\\p.exe'], { running })
    allowed(['D:\\Przenośne\\Program\\stare.log', 'D:\\Przenośne\\Inny'], { running })
  })

  it('keeps what the user marked, also when it lies deeper', () => {
    const keep = ['D:\\Praca\\Projekt', 'E:\\']
    refused(['D:\\Praca', 'D:\\praca\\projekt', 'D:\\Praca\\Projekt\\x', 'E:\\cokolwiek'], {}, keep)
    allowed(['D:\\Praca\\Projekt 2', 'D:\\x'], {}, keep)
  })

  it('gives a thing back to its place even when a cloud or a program has come there since', () => {
    const facts = { synced: ['D:\\Dane'], programs: ['D:\\Dane\\Program|Program'] }
    const system = (path: string): unknown => tool.ask({ of: 'system', path, facts })[0]!.why
    expect(system('D:\\Dane\\Program\\x')).toBeNull()
    for (const p of ['C:\\Windows\\System32\\x.dll', 'C:\\Users\\Obcy\\x', 'C:\\ProgramData\\RegulatedSpace\\x', 'C:\\Program Files', 'D:\\$RegulatedSpace.Quarantine\\x']) expect(system(p), p).toBeTruthy()
  })
})

describe.skipIf(!able)('things inside a folder', () => {
  const inside = (name: string, o: { dir?: boolean; attributes?: number; tag?: number } = {}): string | null => tool.ask({ of: 'inside', name, ...o })[0]!.why as string | null

  it('refuses repositories, marks of synchronisation and names nobody could open', () => {
    for (const n of ['.git', '.HG', '.svn', '.stfolder', '.dropbox', '.sync', '.tmp.driveupload', '.tmp.drivedownload', 'a*b', 'a?b', 'a:b', 'a|b', 'a\\b', 'a\u0001b', '$RegulatedSpace.Quarantine']) expect(inside(n), n).toBeTruthy()
    for (const n of ['a.txt', '.gitignore', 'koniec.', 'spacja ', 'git', '\ud800']) expect(inside(n), n).toBeNull()
  })

  it('knows a repository without a working folder by the three things every one has', () => {
    const bare = (...names: string[]): unknown => tool.ask({ of: 'bare', names })[0]!.bare
    expect(bare('config', 'HEAD', 'hooks', 'objects', 'refs')).toBe(true)
    expect(bare('head', 'OBJECTS', 'refs')).toBe(true)
    for (const names of [['HEAD', 'refs'], ['objects', 'refs', 'x'], ['HEAD', 'objects'], []]) expect(bare(...names), names.join()).toBe(false)
  })

  it('refuses the folder of Google Drive, not a file of that name', () => {
    for (const n of ['My Drive', 'Mój dysk']) {
      expect(inside(n, { dir: true })).toMatch(/synchronizowany/)
      expect(inside(n)).toBeNull()
    }
  })

  it('refuses files of a cloud by their kind and by their marks', () => {
    for (const tag of [0x9000001a, 0x9000101a, 0x9000701a, 0x9000f01a]) expect(inside('x', { tag }), tag.toString(16)).toMatch(/chmur/)
    for (const attributes of [0x1000, 0x40000, 0x80000, 0x100000, 0x400000]) expect(inside('x', { attributes }), attributes.toString(16)).toMatch(/chmur/)
  })

  it('knows links and compression, and nothing it does not know', () => {
    for (const tag of [0xa0000003, 0xa000000c, 0xa000001d]) expect(inside('x', { tag, dir: tag === 0xa0000003 }), tag.toString(16)).toBeNull()
    for (const tag of [0x80000017, 0x8000001b, 0x80000023]) expect(inside('x', { tag }), tag.toString(16)).toBeNull()
    for (const tag of [0x80000013, 0xc0000014, 0x9000001c, 0x12345]) expect(inside('x', { tag }), tag.toString(16)).toMatch(/nie zna/)
    expect(inside('x', { tag: 0x80000017, dir: true })).toMatch(/nie zna/)
  })
})

describe.skipIf(!able)('places other programs write down', () => {
  const place = (raw: string): unknown => tool.ask({ of: 'place', raw })[0]!.place

  it('reads a folder as Windows would', () => {
    expect(place('"C:/Program Files/Edytor/"')).toBe('C:\\Program Files\\Edytor')
    expect(place('\\??\\D:\\\\Gry\\\\Zamek')).toBe('D:\\Gry\\Zamek')
    expect(place('%ProgramFiles%\\Edytor')).toBe('C:\\Program Files\\Edytor')
    expect(place('%programfiles(x86)%\\Edytor')).toBe('C:\\Program Files (x86)\\Edytor')
    expect(place('%ProgramW6432%\\Edytor')).toBe('C:\\Program Files\\Edytor')
    expect(place('%ProgramData%\\Edytor\\')).toBe('C:\\ProgramData\\Edytor')
    expect(place('%SystemDrive%\\Edytor')).toBe('C:\\Edytor')
    expect(place('%windir%\\x')).toBe('C:\\Windows\\x')
    expect(place('%LocalAppData%\\Programs\\x')).toBe(`${home}\\AppData\\Local\\Programs\\x`)
    for (const raw of ['', '%Nieznana%\\x', 'C:', 'x\\y', '\\\\serwer\\x', 'C:\\a\\..\\b', 'C:\\a:b', '%ProgramFiles']) expect(place(raw), raw).toBeNull()
  })

  it('finds the libraries and games in the files of Steam', () => {
    const values = (text: string, key: string): unknown => tool.ask({ of: 'vdf', text, key })[0]!.values
    const libraries = '"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"C:\\\\Program Files (x86)\\\\Steam"\n\t\t"label"\t""\n\t}\n\t"1"\n\t{\n\t\t"path"\t"D:\\\\Gry \\"duże\\""\n\t}\n}'
    expect(values(libraries, 'path')).toEqual(['C:\\Program Files (x86)\\Steam', 'D:\\Gry "duże"'])
    expect(values('"AppState" { "appid" "1" "name" "path" "installdir" "Zamek" }', 'installdir')).toEqual(['Zamek'])
    // Neither a value that reads like the key nor a text that was cut off.
    expect(values('"AppState" { "name" "path" "installdir" "Zamek" }', 'path')).toEqual([])
    for (const text of ['"path"', '"path" "C:\\\\x', '{', '', '"path" { "x" "y" }']) expect(values(text, 'path'), text).toEqual([])
  })
})

describe.skipIf(!able)('names of things that come back', () => {
  const next = (name: string, attempt: number, dir = false): string => tool.ask({ of: 'next', name, attempt, dir })[0]!.name as string

  it('says that the thing was brought back, before the ending of a file', () => {
    expect(next('raport.txt', 0)).toBe('raport.txt')
    expect(next('raport.txt', 1)).toBe('raport (przywrócone).txt')
    expect(next('raport.txt', 2)).toBe('raport (przywrócone 2).txt')
    expect(next('Folder.2024', 1, true)).toBe('Folder.2024 (przywrócone)')
    expect(next('.env', 1)).toBe('.env (przywrócone)')
    expect(next('bez', 1)).toBe('bez (przywrócone)')
  })

  it('stays within what NTFS allows and does not cut a character in half', () => {
    expect(next('a'.repeat(251) + '.txt', 1)).toHaveLength(255)
    expect(next('a'.repeat(251) + '.txt', 1)).toMatch(/a \(przywrócone\)\.txt$/)
    const pairs = next('😀'.repeat(127), 1)
    expect(pairs.length).toBeLessThanOrEqual(255)
    expect(() => encodeURIComponent(pairs)).not.toThrow()
    expect(next('.' + 'x'.repeat(254), 1)).toHaveLength(255)
    expect(next('a.' + 'x'.repeat(253), 3)).toHaveLength(255)
  })
})

describe.skipIf(!able)('state after a cut-off', () => {
  it('follows from what lies on the disk', () => {
    const state = (item: boolean, meta: boolean, restoring = false, purging = false): unknown => tool.ask({ of: 'state', item, meta, restoring, purging })[0]!.state
    expect(state(true, true)).toBe('Held')
    expect(state(false, true)).toBe('NotMoved')
    expect(state(false, false)).toBe('NotMoved')
    // The restoring did not come to be: the thing is still here.
    expect(state(true, true, true)).toBe('Held')
    expect(state(false, true, true)).toBe('Restored')
    expect(state(true, true, false, true)).toBe('PartlyPurged')
    expect(state(false, true, false, true)).toBe('Purged')
    // What was left of a cut-off removal went back.
    expect(state(true, true, true, true)).toBe('PartlyPurged')
    expect(state(false, true, true, true)).toBe('Restored')
    for (const r of [false, true]) for (const p of [false, true]) expect(state(true, false, r, p)).toBe('Unknown')
  })
})

describe.skipIf(!able)('description beside the thing', () => {
  const id = '0123456789abcdef0123456789abcdef'
  const security = Buffer.alloc(24, 1).toString('base64')
  const good = {
    version: 1, id, path: '\\Dane\\Folder. \\plik.txt', dir: false, reference: '-9223372036854775807', bytes: 4096, files: 1, movedAt: 1_000_000, reason: 'Nieużywane', shortName: 'PLIK~1.TXT', attributes: 33,
    times: ['132000000000000001', '132000000000000002', '132000000000000003', '132000000000000004'],
    parents: [{ name: '', security }, { name: 'Dane', security }, { name: 'Folder. ', security }]
  }
  const parse = (o: unknown, as = id, now = 0): Answer => tool.ask({ of: 'meta', json: typeof o === 'string' ? o : JSON.stringify(o), id: as, now })[0]!

  it('comes back as it was written, with every digit', () => {
    const a = parse(good)
    expect(a.error).toBeUndefined()
    expect(JSON.parse(a.json as string)).toEqual(good)
    expect(a.name).toBe('plik.txt')
    const half = { ...good, path: '\\Dane\\Folder. \\\ud83d', shortName: null }
    expect(JSON.parse(parse(half).json as string)).toEqual(half)
  })

  it('is ready to be removed after 14 days, not a moment sooner', () => {
    expect(parse(good, id, 1_000_000 + 14 * 86_400_000 - 1).expired).toBe(false)
    expect(parse(good, id, 1_000_000 + 14 * 86_400_000).expired).toBe(true)
  })

  it('is not believed when anything in it is not what the service writes', () => {
    const bad: Record<string, unknown>[] = [
      { version: 2 }, { version: '1' }, { id: 'f'.repeat(32) }, { path: null }, { path: 'Dane\\Folder. \\plik.txt' }, { path: '\\Dane\\..\\plik.txt' }, { path: '\\Dane\\.\\plik.txt' }, { path: '\\Dane\\\\plik.txt' }, { path: '\\Dane\\Folder. \\' }, { path: '\\' },
      { path: '\\Dane\\Folder. \\plik.txt:strumień' }, { path: '\\Dane\\Folder. /x\\plik.txt' }, { path: '\\Dane\\Inny\\plik.txt' }, { path: 'C:\\Dane\\Folder. \\plik.txt' }, { path: '\\\\?\\C:\\x' }, { path: `\\Dane\\Folder. \\${'x'.repeat(256)}` },
      { dir: 1 }, { dir: undefined }, { reference: 12 }, { reference: '12x' }, { reference: undefined }, { bytes: -1 }, { bytes: 1.5 }, { bytes: '4096' }, { files: -1 }, { files: null }, { movedAt: -5 }, { reason: null }, { shortName: 'A\\B' }, { shortName: 'ZADLUGA~1.TXTX' }, { shortName: '..' },
      { attributes: -1 }, { attributes: 2 ** 33 }, { times: good.times.slice(1) }, { times: [1, 2, 3, 4] }, { times: ['-1', '1', '1', '1'] }, { times: null }, { parents: good.parents.slice(1) }, { parents: [...good.parents, good.parents[2]] }, { parents: null },
      { parents: [good.parents[0], good.parents[2], good.parents[1]] }, { parents: good.parents.map((p) => ({ ...p, security: 'x' })) }, { parents: good.parents.map((p) => ({ ...p, security: 'AAAA' })) }, { parents: good.parents.map(() => null) }
    ]
    const answers = tool.ask(...bad.map((change) => ({ of: 'meta', json: JSON.stringify({ ...good, ...change }), id })))
    expect(bad.filter((_, i) => !answers[i]!.error)).toEqual([])
    for (const text of ['', '{', '[]', 'null', JSON.stringify(good).slice(0, -1), JSON.stringify(good) + '{}']) expect(parse(text).error, text.slice(0, 20)).toBeTruthy()
    expect(parse(good, 'f'.repeat(32)).error).toBeTruthy()
  })

  it('has a list of what was inside, whole or not at all', () => {
    const references = ['1', '281474976710656', '-9223372036854775808', '9223372036854775807']
    expect(tool.ask({ of: 'content', references })[0]).toEqual({ count: 4, same: true })
    expect(tool.ask({ of: 'content', references: [] })[0]).toEqual({ count: 0, same: true })
    for (const cut of [1, 8, 32, 40]) expect(tool.ask({ of: 'content', references, cut })[0]!.error, String(cut)).toBeTruthy()
  })
})

describe.skipIf(!able)('description of a removal', () => {
  it('writes numbers and sizes exactly as the window does', () => {
    const sizes = [0, 1, 1023, 1024, 1025, 1075, 1076, 102_348, 102_349, 102_400, 1_048_063, 1_048_064, 1_048_575, 1_048_576, 4_509_715_661, 107_374_182_400, 1_099_511_627_775, 1.5 * 2 ** 40, 2 ** 50, 2 ** 52]
    for (let i = 0; i < 300; i++) sizes.push(Math.floor(2 ** (i / 6)))
    const counts = [0, 1, 2, 4, 5, 11, 12, 14, 21, 22, 25, 112, 122, 1000, 12_345, 1_234_567]
    const cases = sizes.map((bytes, i) => ({ files: counts[i % counts.length]!, bytes }))
    const said = tool.ask(...cases.map((c) => ({ of: 'summary', ...c }))).map((a) => a.text)
    expect(said).toEqual(cases.map((c) => `Usuń trwale: ${counted(c.files, 'plik', 'pliki', 'plików')}, ${formatSize(c.bytes)}`))
  })
})

describe.skipIf(!able)('description of a consent to take what belongs to an administrator', () => {
  const said = (paths: string[], files = 12, bytes = 1.2 * 2 ** 30): { text: string; valid: boolean } => tool.ask({ of: 'allow', files, bytes: Math.round(bytes), paths })[0]! as unknown as { text: string; valid: boolean }
  const start = 'Przeniesienie do kwarantanny rzeczy należących do administratora: 12\u00a0plików, 1,2\u00a0GB: '

  it('says how much and what, in a text the window of Windows shows whole', () => {
    expect(said(['C:\\ProgramData\\Dostawca'])).toEqual({ text: `${start}C:\\ProgramData\\Dostawca`, valid: true })
    expect(said(['C:\\ProgramData\\Dostawca', 'D:\\x', 'D:\\y'])).toEqual({ text: `${start}C:\\ProgramData\\Dostawca i jeszcze 2`, valid: true })
    // Nothing that could turn the text around or end it.
    expect(said(['C:\\ProgramData\\a\u202Egpj\ud83d\ude00\u0007\u2028.txt'])).toEqual({ text: `${start}C:\\ProgramData\\a?gpj????.txt`, valid: true })
    for (const n of [100, 150, 240]) {
      const long = said([`C:\\ProgramData\\${'x'.repeat(n)}\\koniec nazwy`, 'D:\\y'], 1_234_567, 2 ** 45)
      expect(long.valid, String(n)).toBe(true)
      expect(long.text).toMatch(/: C:\\ProgramData\\x*(…x*)?\\koniec nazwy i jeszcze 1$/)
      expect(long.text.length).toBeLessThanOrEqual(200)
    }
  })
})

describe.skipIf(!able)('exit codes of the programs with rights', () => {
  it('have a sentence each and a code the window knows', () => {
    const all = tool.ask({ of: 'exit' })[0]!.codes as { name: string; exit: number; code: string; text: string }[]
    expect(new Set(all.map((c) => c.exit)).size).toBe(all.length)
    expect(all.filter((c) => c.name !== 'Unexpected' && /\(kod \d+\)/.test(c.text)).map((c) => c.name)).toEqual([])
    const of = (exit: number): unknown[] => all.filter((c) => c.exit === exit).map(({ code, text }) => [code, text.split('.')[0]])
    expect(of(19)).toEqual([['odmowa', 'W kwarantannie coś leży albo nie da się tego sprawdzić na którymś dysku']])
    expect(of(50)).toEqual([['zmienione', 'Zawartość kwarantanny zmieniła się od przygotowania operacji']])
    expect(of(51)).toEqual([['czesciowo', 'Części rzeczy nie udało się usunąć i nadal leżą w kwarantannie']])
    expect(of(52)).toEqual([['zajete', 'Trwa inna operacja na kwarantannie']])
  })
})
