/** The pure parts of the service's „Co zamula” (helper/src/Service/Slow), through helper/tests/slow-cli. */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// CI always has the .NET SDK; a computer without it can still run the rest of the tests.
const able = !!process.env.CI || spawnSync('dotnet', ['--version']).status === 0

let dir = ''
beforeAll(() => {
  if (!able) return
  dir = mkdtempSync(join(tmpdir(), 'rs-slow-'))
  execFileSync('dotnet', ['build', resolve('helper/tests/slow-cli/slow-cli.csproj'), '-c', 'Release', '-v', 'q', '--nologo', '-o', join(dir, 'bin'), `-p:BaseIntermediateOutputPath=${join(dir, 'obj')}/`], { stdio: 'inherit' })
}, 180_000)
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
})

type Answer = Record<string, unknown> & { error?: string }
function ask(...questions: Record<string, unknown>[]): Answer[] {
  const out = execFileSync('dotnet', [join(dir, 'bin', 'slow-cli.dll')], { input: questions.map((q) => JSON.stringify(q)).join('\n') + '\n', encoding: 'utf8' })
  return out.trim().split('\n').map((l) => JSON.parse(l) as Answer)
}
const one = (q: Record<string, unknown>): Answer => ask(q)[0]!

it.skipIf(!able)('nazwa, która znika z rejestru w trakcie czytania, nie kończy polecenia', () => {
  expect(one({ of: 'names', gone: 30 })).toEqual(expect.objectContaining({ names: ['a', 'b'] }))
  expect(() => one({ of: 'names', gone: 1000 })).toThrow('No more data is available')
  // Any other trouble does not go away by asking again.
  expect(() => one({ of: 'names', gone: 1, code: 1018 })).toThrow('No more data is available')
})

it.skipIf(!able)('polecenie do usługi, która właśnie skończyła, idzie do następnej; wysłane i bez odpowiedzi się nie powtarza', () => {
  const link = (...ends: string[]): Answer => slowly({}, ...ends)
  const slowly = (how: { slow?: number; patience?: number }, ...ends: string[]): Answer => {
    const r = one({ of: 'pipe', ends, ...how }) as { lines: string[]; links: number; heard: string[] }
    return { ...r, lines: r.lines.map((l) => JSON.parse(l) as unknown) }
  }
  const broken = { re: 7, ok: false, code: 'blad', error: 'Usługa pomocnika przerwała połączenie.' }
  expect(link()).toEqual({ lines: [{ re: 7, ok: true }], links: 1, heard: ['changes.list'] })
  expect(link('przed')).toEqual({ lines: [{ re: 7, ok: true }], links: 2, heard: ['changes.list'] })
  expect(link('przed', 'przed', 'przed')).toEqual({ lines: [broken], links: 3, heard: [] })
  expect(link('po')).toEqual({ lines: [broken], links: 1, heard: ['changes.list'] })
  // .NET has two names for the end of a connection; the second one used to end the whole agent.
  expect(link('odwołane')).toEqual({ lines: [{ re: 7, ok: true }], links: 2, heard: ['changes.list'] })
  // The window has stopped waiting, so nothing may be done any more.
  const late = { re: 7, ok: false, code: 'blad', error: expect.stringContaining('nie była gotowa na czas') as unknown }
  // `sent: false` only where not one letter of it was written.
  expect(slowly({ slow: 600, patience: 200 })).toEqual({ lines: [{ ...late, sent: false }], links: 1, heard: [] })
  expect(slowly({ slow: 600, patience: 1000 }, 'przed')).toEqual({ lines: [late], links: 2, heard: [] })
})

describe.skipIf(!able)('the processes of an uninstaller', () => {
  /** Each look: [number, parent, when it was created]; the uninstallation began at 100 with the process 10. `ours`: those that show themselves whose they are, when nobody knows who has opened them. */
  const tree = (list: number[][][], o: { foreign?: number[]; ours?: number[]; before?: number[][] } = {}): Answer => one({ of: 'tree', first: 10, started: 100, foreign: o.foreign ?? [], ours: o.ours ?? [], before: o.before ?? [[4, 0, 1]], looks: list })
  const looks = (list: number[][][], foreign: number[] = []): unknown => tree(list, { foreign }).looks

  it('are all that it has opened, also after the first of them has ended', () => {
    expect(looks([[[4, 0, 1], [10, 4, 100]], [[4, 0, 1], [11, 10, 110], [12, 11, 111]], [[4, 0, 1], [12, 11, 111]], [[4, 0, 1]]])).toEqual(['own', 'own', 'own', 'none'])
    // It ended before the first look: its number alone says whose children the others are.
    expect(looks([[[11, 10, 101]], []])).toEqual(['own', 'none'])
  })

  it('and not a program that has got the number of one that ended', () => {
    // 11 ended, and a browser opened from the desktop (4) is 11 now, with a child of its own.
    expect(looks([[[4, 0, 1], [10, 4, 100], [11, 10, 110]], [[4, 0, 1], [11, 4, 300]], [[4, 0, 1], [11, 4, 300], [20, 11, 310]]])).toEqual(['own', 'none', 'none'])
    // The same with the first one, seen or not.
    expect(looks([[[4, 0, 1], [10, 4, 100]], [[4, 0, 1], [10, 4, 300], [20, 10, 310]]])).toEqual(['own', 'none'])
    expect(looks([[[4, 0, 1]], [[4, 0, 1], [10, 4, 300], [20, 10, 310]]])).toEqual(['none', 'none'])
  })

  it('nor what such a program has opened, once it has ended and its number belongs to nobody', () => {
    const s = [4, 0, 1]
    expect(looks([[s, [10, 4, 100]], [s, [10, 4, 200], [20, 10, 210]], [s, [20, 10, 210]], [s, [20, 10, 210], [21, 20, 400]]])).toEqual(['own', 'none', 'none', 'none'])
    // The same while the uninstaller itself works on, under another number.
    expect(looks([[s, [10, 4, 100], [11, 10, 105]], [s, [10, 4, 200], [11, 10, 105], [20, 10, 210]], [s, [11, 10, 105], [20, 10, 210]], [s, [20, 10, 210]]])).toEqual(['own', 'own', 'own', 'none'])
  })

  it('one that showed nothing of its own when it was first seen is not taken in later, nor is what it opens', () => {
    const s = [4, 0, 1]
    expect(tree([[s, [10, 4, 100]], [s, [13, 12, 120]], [s, [13, 12, 120], [14, 13, 130]]], { ours: [14] })).toMatchObject({ looks: ['own', 'none', 'none'], asked: [13] })
    // The number of its parent used again by a younger process says nothing of who opened it.
    expect(tree([[s, [10, 4, 100]], [s, [12, 4, 130], [13, 12, 120]], [s, [13, 12, 120]]], { ours: [13] })).toMatchObject({ looks: ['own', 'own', 'own'] })
  })

  it('a child that is older than the new owner of the number is still of the uninstaller', () => {
    expect(looks([[[4, 0, 1], [10, 4, 100]], [[4, 0, 1], [10, 4, 300], [12, 10, 200]]])).toEqual(['own', 'own'])
  })

  it('a number of a stranger used again by the uninstaller is the uninstaller', () => {
    expect(looks([[[10, 4, 100], [11, 10, 110]], [[10, 4, 100], [11, 10, 120]]], [])).toEqual(['own', 'own'])
    expect(looks([[[10, 4, 100], [11, 10, 110]], [[11, 10, 110]]], [11])).toEqual(['own', 'foreign'])
  })

  it('one whose parent came and went between two looks is of the uninstaller when it shows that itself', () => {
    // Firefox: helper.exe (10) → helper.exe (11) → uninstaller.exe (12, 160 ms) → Un_A.exe (13), which then opens 14.
    const firefox = [[[4, 0, 1], [10, 4, 100], [11, 10, 105]], [[4, 0, 1], [13, 12, 120]], [[4, 0, 1], [13, 12, 120], [14, 13, 200]], [[4, 0, 1], [14, 13, 200]], [[4, 0, 1]]]
    expect(tree(firefox, { ours: [13] })).toMatchObject({ looks: ['own', 'own', 'own', 'own', 'none'], asked: [13] })
    // All between the start and the first look.
    expect(tree([[[4, 0, 1], [13, 12, 120]], [[4, 0, 1]]], { ours: [13] })).toMatchObject({ looks: ['own', 'none'], asked: [13] })
    // An installer somebody has started meanwhile is asked about too, once, and is not of it.
    expect(tree([firefox[0]!, [[4, 0, 1], [13, 12, 120]], [[4, 0, 1], [13, 12, 120]]])).toMatchObject({ looks: ['own', 'none', 'none'], asked: [13] })
  })

  it('a process is not even asked about when its parent is known or nothing of the uninstaller was left to open it', () => {
    const all = { ours: [20, 21, 22] }
    // Opened by the desktop (4), by a program that was there before (5, which has ended since) and there before the uninstallation itself.
    expect(tree([[[4, 0, 1], [10, 4, 100], [20, 4, 110]], [[4, 0, 1]]], all)).toMatchObject({ looks: ['own', 'none'], asked: [] })
    expect(tree([[[4, 0, 1], [10, 4, 100], [20, 5, 110]], [[4, 0, 1], [20, 5, 110]]], { ...all, before: [[4, 0, 1], [5, 4, 50]] })).toMatchObject({ looks: ['own', 'none'], asked: [] })
    expect(tree([[[10, 4, 100], [20, 9, 99]], [[20, 9, 99]]], all)).toMatchObject({ looks: ['own', 'none'], asked: [] })
    // The whole tree had ended by the look before.
    expect(tree([[[10, 4, 100]], [[4, 0, 1]], [[4, 0, 1], [20, 19, 300]]], all)).toMatchObject({ looks: ['own', 'none', 'none'], asked: [] })
    // The number of its parent was of a program that had ended by then, so that one has not opened it.
    expect(tree([[[10, 4, 100], [19, 4, 90]], [[10, 4, 100]], [[20, 19, 300]]], all)).toMatchObject({ looks: ['own', 'own', 'own'], asked: [20] })
  })

  it('a command line names a folder only as a whole', () => {
    const names = (command: string, folder = 'C:\\Program Files\\Mozilla Firefox\\uninstall'): unknown => one({ of: 'names folder', command, folder }).names
    expect(names('"C:\\Users\\Test\\AppData\\Local\\Temp\\~nsuA.tmp\\Un_A.exe"  _?=C:\\Program Files\\Mozilla Firefox\\uninstall')).toBe(true)
    expect(names('"_iu14D2N.tmp" /SECONDPHASE="c:\\program files\\mozilla firefox\\UNINSTALL\\unins000.exe" /FIRSTPHASEWND=$1')).toBe(true)
    expect(names('"x.exe" "C:\\Program Files\\Mozilla Firefox\\uninstall" /S')).toBe(true)
    expect(names('"x.exe" _?=C:\\Program Files\\Mozilla Firefox\\uninstall 2')).toBe(false)
    expect(names('"Un_A.exe" _?=C:\\Program Files\\Mozilla Firefox')).toBe(false)
    expect(names('"Un_A.exe" _?=C:\\Program Files\\Mozilla Firefox ESR', 'C:\\Program Files\\Mozilla Firefox')).toBe(false)
    expect(names('"Un_A.exe" _?=C:\\Program Files\\Mozilla Firefox2;C:\\Program Files\\Mozilla Firefox', 'C:\\Program Files\\Mozilla Firefox')).toBe(true)
    expect(names('')).toBe(false)
  })
})

describe.skipIf(!able)('command line of a startup entry', () => {
  const app = 'C:\\Program Files\\App\\app.exe'
  const split = (command: string, files = [app]): Answer => one({ of: 'split', command, files })

  it('finds the program with quotes, without them and without .exe', () => {
    expect(split(`"${app}" --min "a b"`)).toMatchObject({ found: true, program: app, arguments: '--min "a b"' })
    expect(split(`${app} --min  x`)).toMatchObject({ found: true, program: app, arguments: '--min  x' })
    expect(split('C:\\Program Files\\App\\app /x')).toMatchObject({ found: true, program: app, arguments: '/x' })
    expect(split(app)).toMatchObject({ found: true, program: app, arguments: '' })
  })

  it('takes the shorter path first, as Windows does', () => {
    expect(split(`${app} x`, [app, 'C:\\Program.exe'])).toMatchObject({ program: 'C:\\Program.exe', arguments: 'Files\\App\\app.exe x' })
  })

  it('names the program whose file is not there, so that a protected one is still recognised', () => {
    expect(split(`"${app}" -x`, [])).toMatchObject({ found: false, program: null, named: app })
    expect(split(`${app} -x`, [])).toMatchObject({ found: false, named: app })
    expect(split('', [])).toMatchObject({ found: false, named: '' })
    expect(split(`"${app}`, [app])).toMatchObject({ found: false, named: app })
  })
})

const utf16 = (s: string): Buffer => Buffer.from(s, 'utf16le')
/** A shortcut as [MS-SHLLINK] describes it. */
function shortcut(o: { path?: string; wide?: string; variables?: string; args?: string; folder?: string; elevated?: boolean; installer?: boolean; idList?: number; network?: boolean }): Buffer {
  const head = Buffer.alloc(76)
  head.writeUInt32LE(76, 0)
  Buffer.from('0114020000000000c000000000000046', 'hex').copy(head, 4)
  const parts: Buffer[] = [head]
  let flags = (o.elevated ? 0x2080 : 0x80) | (o.installer ? 0x1000 : 0)
  if (o.idList) {
    flags |= 1
    const list = Buffer.alloc(2 + o.idList, 7)
    list.writeUInt16LE(o.idList, 0)
    parts.push(list)
  }
  if (o.path !== undefined) {
    flags |= 2
    const size = o.wide === undefined ? 0x1c : 0x24
    const narrow = Buffer.from(`${o.path}\0`, 'latin1')
    const wide = o.wide === undefined ? Buffer.alloc(0) : utf16(`${o.wide}\0`)
    const info = Buffer.alloc(size)
    info.writeUInt32LE(size + narrow.length + 1 + wide.length + (wide.length ? 2 : 0), 0)
    info.writeUInt32LE(size, 4)
    info.writeUInt32LE(o.network ? 2 : 1, 8)
    info.writeUInt32LE(size, 16)
    info.writeUInt32LE(size + narrow.length, 24)
    if (wide.length) {
      info.writeUInt32LE(size + narrow.length + 1, 28)
      info.writeUInt32LE(size + narrow.length + 1 + wide.length, 32)
    }
    parts.push(info, narrow, Buffer.alloc(1), wide, Buffer.alloc(wide.length ? 2 : 0))
  }
  for (const [flag, value] of [[0x10, o.folder], [0x20, o.args]] as const) {
    if (value === undefined) continue
    flags |= flag
    const count = Buffer.alloc(2)
    count.writeUInt16LE(value.length, 0)
    parts.push(count, utf16(value))
  }
  if (o.variables !== undefined) {
    flags |= 0x200
    const block = Buffer.alloc(0x314)
    block.writeUInt32LE(0x314, 0)
    block.writeUInt32LE(0xa0000001, 4)
    utf16(o.variables).copy(block, 8 + 260)
    parts.push(block)
  }
  head.writeUInt32LE(flags, 20)
  return Buffer.concat([...parts, Buffer.alloc(4)])
}

describe.skipIf(!able)('shortcut read without the shell', () => {
  const link = (b: Buffer): unknown => one({ of: 'link', hex: b.toString('hex') }).link
  const plain = { arguments: '', folder: null, elevated: false, installer: false }

  it('gives the target, the arguments and the folder', () => {
    expect(link(shortcut({ path: 'C:\\App\\a.exe', args: ' -a "b c" ', folder: '%A%\\ż', idList: 30 }))).toEqual({ target: 'C:\\App\\a.exe', arguments: '-a "b c"', folder: '%A%\\ż', elevated: false, installer: false })
    expect(link(shortcut({ path: 'C:\\?.exe', wide: 'C:\\Żółw\\ż.exe' }))).toEqual({ ...plain, target: 'C:\\Żółw\\ż.exe' })
    expect(link(shortcut({ path: 'C:\\App\\a.exe', variables: '%ProgramFiles%\\a.exe', elevated: true }))).toEqual({ ...plain, target: '%ProgramFiles%\\a.exe', elevated: true })
  })

  it('knows a shortcut that Windows Installer opens, whatever file it names', () => {
    expect(link(shortcut({ path: 'C:\\Windows\\Installer\\{1}\\ikona.exe', installer: true }))).toMatchObject({ target: 'C:\\Windows\\Installer\\{1}\\ikona.exe', installer: true })
  })

  it('has no target when it leads to a network or to no file', () => {
    expect(link(shortcut({ path: 'x', network: true }))).toMatchObject({ target: null })
    expect(link(shortcut({ idList: 40, args: 'x' }))).toEqual({ ...plain, target: null, arguments: 'x' })
  })

  it('refuses what is not a shortcut, and one cut anywhere never breaks it', () => {
    expect(link(Buffer.alloc(200))).toBeNull()
    const whole = shortcut({ path: 'C:\\App\\a.exe', wide: 'C:\\App\\a.exe', args: '-x', folder: 'C:\\App', variables: '%A%\\a.exe', idList: 9 })
    const answers = ask(...Array.from({ length: whole.length }, (_, i) => ({ of: 'link', hex: whole.subarray(0, i).toString('hex') })))
    for (const a of answers) expect(a).not.toHaveProperty('error')
    // Every length and offset made huge.
    const broken = Array.from({ length: (whole.length - 20) >> 2 }, (_, i) => {
      const b = Buffer.from(whole)
      b.writeUInt32LE(i % 2 ? 0x7fffffff : 0xffffffff, 20 + 4 * i)
      return { of: 'link', hex: b.toString('hex') }
    })
    for (const a of ask(...broken)) expect(a).not.toHaveProperty('error')
  })
})

describe.skipIf(!able)('protected programs', () => {
  const guard = (service: string | null, program: string | null, publisher: string | null, more: object = {}): unknown => one({ of: 'guard', service, program, publisher, ...more }).guard

  it('security of any maker, by its service, folder or publisher', () => {
    const PF = 'C:\\Program Files'
    const known: [string | null, string | null, string | null][] = [
      ['uhssvc', null, null], [null, `${PF}\\Microsoft Update Health Tools\\uhssvc.exe`, 'Microsoft Corporation'],
      ['a2AntiMalware', `${PF}\\Emsisoft Anti-Malware\\a2service.exe`, null], [null, 'C:\\x\\a2start.exe', 'Emsisoft Ltd'],
      ['WRSVC', `${PF}\\Webroot\\WRSA.exe`, null], [null, 'C:\\x\\WRSA.exe', 'Webroot'], [null, 'C:\\x\\a.exe', 'Webroot Inc.'],
      ['CmdAgent', `${PF}\\COMODO\\COMODO Internet Security\\cmdagent.exe`, null], [null, 'C:\\x\\a.exe', 'COMODO'], [null, 'C:\\x\\a.exe', 'Comodo Security Solutions, Inc.'],
      ['vsmon', `${PF} (x86)\\CheckPoint\\ZoneAlarm\\vsmon.exe`, null], [null, 'C:\\x\\a.exe', 'Check Point Software Technologies Ltd.'], [null, 'C:\\x\\a.exe', 'Zone Labs, LLC'],
      ['NanoServiceMain', `${PF} (x86)\\Panda Security\\Panda Security Protection\\PSANHost.exe`, null], [null, 'C:\\x\\a.exe', 'Panda Security, S.L.'],
      [null, 'C:\\x\\a.exe', 'Norton'], [null, 'C:\\x\\a.exe', 'CrowdStrike, Inc.'], [null, 'C:\\x\\a.exe', 'SentinelOne'], [null, 'C:\\x\\a.exe', 'Doctor Web, Ltd.'],
      [null, 'C:\\x\\a.exe', 'Fortinet Inc.'], [null, 'C:\\x\\a.exe', 'Quick Heal Technologies Ltd.'], [null, 'C:\\x\\a.exe', 'AhnLab, Inc.'], [null, 'C:\\x\\a.exe', 'Sophos BV'],
      [null, `${PF}\\ESET\\ESET Security\\ekrn.exe`, null], [null, `${PF}\\Malwarebytes\\Anti-Malware\\mbam.exe`, null], [null, `${PF}\\Bitdefender\\Bitdefender Security\\bdagent.exe`, null]
    ]
    for (const row of known) expect([...row, guard(...row)]).toEqual([...row, 'zabezpieczenia'])
  })

  it('a maker nobody could read is no proof of an ordinary program', () => {
    const unread = { unread: true }
    expect(guard('Spotify', 'C:\\x\\Spotify.exe', null, unread)).toBe('nie-wiadomo')
    // The warning of another one would hide what is not known.
    expect(guard(null, 'C:\\Program Files\\Tailscale\\tailscale-ipn.exe', null, unread)).toBe('nie-wiadomo')
    // What is known without the maker stays known.
    expect(guard('WinDefend', null, null, unread)).toBe('zabezpieczenia')
    expect(guard(null, 'C:\\Program Files\\ESET\\ESET Security\\ekrn.exe', null, unread)).toBe('zabezpieczenia')
  })

  it('of two answers the stricter one counts, whichever comes first', () => {
    const [app, tailscale, eset] = ['C:\\x\\a.exe', 'C:\\Program Files\\Tailscale\\a.exe', 'C:\\Program Files\\ESET\\a.exe']
    for (const [a, b, both] of [[app, tailscale, 'tailscale'], [tailscale, eset, 'zabezpieczenia'], [app, eset, 'zabezpieczenia'], [app, app, null]]) for (const [x, y] of [[a, b], [b, a]]) expect([x, y, guard(null, x!, null, { and: y })]).toEqual([x, y, both])
    for (const [a, both] of [[app, 'nie-wiadomo'], [tailscale, 'nie-wiadomo'], [eset, 'zabezpieczenia']]) {
      expect([a, guard(null, a!, null, { and: app, unreadToo: true })]).toEqual([a, both])
      expect([a, guard(null, app, null, { unread: true, and: a })]).toEqual([a, both])
    }
  })

  it('an ordinary program stays ordinary', () => {
    for (const row of [['Spotify', 'C:\\x\\Spotify.exe', 'Spotify Ltd'], ['gupdate', 'C:\\Program Files\\Google\\Update\\GoogleUpdate.exe', 'Google LLC'], [null, 'C:\\Program Files\\Microsoft Office\\root\\a.exe', 'Microsoft Corporation'], [null, 'C:\\x\\a.exe', null], [null, 'C:\\Program Files\\K7 Player\\a.exe', 'Kadr']] as [string | null, string, string | null][]) expect([row[1], guard(...row)]).toEqual([row[1], null])
  })
})

describe.skipIf(!able)('task of a delayed start', () => {
  it('of an entry common to all accounts starts for each of them, also side by side', () => {
    const xml = String(one({ of: 'task', shared: true, name: 'a', program: 'C:\\a.exe', arguments: '' }).xml)
    expect(xml).toContain('<LogonTrigger>\r\n      <Enabled>true</Enabled>\r\n      <Delay>PT5M</Delay>')
    expect(xml).toContain('<Principal id="Author">\r\n      <GroupId>S-1-5-32-545</GroupId>\r\n      <RunLevel>LeastPrivilege</RunLevel>\r\n    </Principal>')
    expect(xml).toContain('<MultipleInstancesPolicy>Parallel</MultipleInstancesPolicy>')
    expect(xml).not.toMatch(/UserId|LogonType|Highest/)
  })

  it('runs as the user, without elevation, after the minutes', () => {
    const xml = String(one({ of: 'task', name: 'Żółw & „s-ka” <1>', program: 'C:\\A & B\\a.exe', arguments: '-x "1 < 2"' }).xml)
    expect(xml).toContain('<LogonTrigger>\r\n      <Enabled>true</Enabled>\r\n      <UserId>S-1-5-21-1-2-3-1001</UserId>\r\n      <Delay>PT5M</Delay>')
    expect(xml).toContain('<LogonType>InteractiveToken</LogonType>\r\n      <RunLevel>LeastPrivilege</RunLevel>')
    expect(xml).toContain('<Command>C:\\A &amp; B\\a.exe</Command>\r\n      <Arguments>-x &quot;1 &lt; 2&quot;</Arguments>')
    expect(xml).not.toContain('Highest')
    expect(xml).not.toContain('WorkingDirectory')
    expect(one({ of: 'task', name: 'a', program: 'a', arguments: '', folder: 'C:\\A & B' }).xml).toContain('<Command>a</Command>\r\n      <WorkingDirectory>C:\\A &amp; B</WorkingDirectory>\r\n    </Exec>')
  })

  it('has a name the scheduler takes', () => {
    expect(one({ of: 'task', name: 'A\\B/C:D*?"<>|\u0001', program: 'a', arguments: '' }).name).toBe('A B C D (01234567)')
    expect(one({ of: 'task', name: '...', program: 'a', arguments: '' }).name).toBe('Program (01234567)')
    expect(String(one({ of: 'task', name: 'x'.repeat(300), program: 'a', arguments: '' }).name)).toHaveLength(71)
  })

  it('refuses a command XML cannot hold instead of changing it', () => {
    expect(one({ of: 'task', name: 'a', program: 'a\u0001', arguments: '' }).error).toBeTruthy()
    expect(one({ of: 'task', name: 'a', program: 'a', arguments: '\ufffe' }).error).toBeTruthy()
  })

  it('knows how a switched off definition looks', () => {
    const off = (xml: string): unknown => one({ of: 'off', xml }).xml
    // The trigger has a switch of its own.
    const trigger = '<Triggers><LogonTrigger><Enabled>true</Enabled></LogonTrigger></Triggers>'
    expect(off(`<Task>${trigger}<Settings><Enabled>true</Enabled><Hidden>true</Hidden></Settings></Task>`)).toBe(`<Task>${trigger}<Settings><Enabled>false</Enabled><Hidden>true</Hidden></Settings></Task>`)
    expect(off(`<Task>${trigger}<Settings><Hidden>true</Hidden></Settings></Task>`)).toBe(`<Task>${trigger}<Settings><Enabled>false</Enabled><Hidden>true</Hidden></Settings></Task>`)
    expect(off(`<Task>${trigger}</Task>`)).toBe(`<Task>${trigger}<Settings><Enabled>false</Enabled></Settings></Task>`)
  })
})

describe.skipIf(!able)('starts of Windows', () => {
  const day = 86_400_000
  const rows = (kinds: number[][], times: number[][]): unknown => one({ of: 'starts', kinds, times }).rows

  it('joins the kind with its measurement, the newest first', () => {
    expect(rows([[day, 0], [3 * day, 1], [2 * day, 2]], [[3 * day + 900, 41_000, 20_000], [day - 1500, 60_000, 30_000]])).toEqual([
      { at: 3 * day, ms: 41_000, mainMs: 20_000, kind: 'szybki' },
      { at: 2 * day, ms: null, mainMs: null, kind: 'hibernacja' },
      { at: day, ms: 60_000, mainMs: 30_000, kind: 'pelny' }
    ])
  })

  it('does not guess: no measurement, no kind, no known kind', () => {
    expect(rows([[day, 0]], [])).toEqual([{ at: day, ms: null, mainMs: null, kind: 'pelny' }])
    expect(rows([], [[day, 5000, 0]])).toEqual([{ at: day, ms: 5000, mainMs: null, kind: null }])
    expect(rows([[day, 7]], [])).toEqual([{ at: day, ms: null, mainMs: null, kind: null }])
    expect(rows([[day, 0]], [[day + 3_600_000, 5000, 1000]])).toHaveLength(2)
  })

  it('gives one measurement to one start, the nearest', () => {
    expect(rows([[day, 0], [day + 100_000, 1]], [[day + 99_000, 5000, 1000]])).toEqual([
      { at: day + 100_000, ms: 5000, mainMs: 1000, kind: 'szybki' },
      { at: day, ms: null, mainMs: null, kind: 'pelny' }
    ])
  })
})

describe.skipIf(!able)('what programs used at the start', () => {
  const process = (name: string, disk: number, cpu: number, line = ''): string =>
    `<Process Name="${name}" PID="1" StartedInTraceSec="1.5"><StartTime>x</StartTime><CommandLine><![CDATA[${line}]]></CommandLine><DiskUsage Units="bytes">${disk}</DiskUsage>\r\n<CpuUsage Units="us">${cpu}</CpuUsage></Process>`
  const file = (body: string): string => `<?xml version="1.0" encoding="UTF-16"?>\r\n<StartupData>${body}</StartupData>`
  const impact = (b: Buffer): Answer => one({ of: 'impact', hex: b.toString('hex') })

  it('adds up the processes of one program, the busiest first', () => {
    const xml = file(process('C:\\a.exe', 100, 5) + process('C:\\b &amp; c.exe', 7, 900, '"x" <DiskUsage>999</DiskUsage> > <') + process('c:\\A.EXE', 20, 6))
    const rows = [{ program: 'C:\\b & c.exe', disk: 7, cpu: 900 }, { program: 'C:\\a.exe', disk: 120, cpu: 11 }]
    expect(impact(Buffer.concat([Buffer.from([0xff, 0xfe]), utf16(xml)]))).toEqual({ rows })
    expect(impact(utf16(xml))).toEqual({ rows })
    expect(impact(Buffer.from(`\ufeff${xml}`))).toEqual({ rows })
  })

  it('says that a file is broken instead of giving a part of it', () => {
    const xml = file(process('C:\\a.exe', 100, 5))
    expect(impact(utf16(xml.slice(0, xml.indexOf(']]>')))).error).toBeTruthy()
    expect(impact(utf16(file(process('C:\\a.exe', 1, 5).replace('>1<', '>1,5<')))).error).toBeTruthy()
    expect(impact(utf16('<html></html>')).error).toBeTruthy()
    expect(impact(Buffer.alloc(0)).error).toBeTruthy()
    expect(impact(utf16(file('')))).toEqual({ rows: [] })
  })
})

describe.skipIf(!able)('health of a disk', () => {
  const nvme = (o: { warning?: number; celsius?: number; spare?: number; used?: number; errors?: bigint }): Answer => {
    const b = Buffer.alloc(512)
    b[0] = o.warning ?? 0
    b.writeUInt16LE((o.celsius ?? 40) + 273, 1)
    b[3] = o.spare ?? 100
    b[4] = 10
    b[5] = o.used ?? 3
    b.writeBigUInt64LE(o.errors ?? 0n, 160)
    return one({ of: 'nvme', hex: b.toString('hex') })
  }

  it('NVMe: good with its wear and temperature', () => {
    expect(nvme({})).toMatchObject({ health: 'dobry', celsius: 40, detail: 'Zużycie według producenta: 3%, zapas: 100%.' })
  })

  it('NVMe: each warning of the disk has its sentence', () => {
    for (const [warning, health, word] of [[1, 'zly', 'zapas'], [4, 'zly', 'niezawodny'], [8, 'zly', 'odczytu'], [2, 'uwaga', 'temperaturę'], [16, 'uwaga', 'prądu']] as const) {
      const r = nvme({ warning })
      expect(r.health, String(warning)).toBe(health)
      expect(r.detail).toContain(word)
      expect(r.detail).toMatch(/\.$/)
    }
    expect(nvme({ used: 95 }).health).toBe('uwaga')
    expect(nvme({ used: 130 }).detail).toContain('130%')
    expect(nvme({ errors: 12n })).toMatchObject({ health: 'uwaga', detail: expect.stringContaining('(12)') as unknown })
    expect(nvme({ used: 130, warning: 4 }).health).toBe('zly')
  })

  it('NVMe: an empty answer is „nie wiadomo”', () => {
    expect(one({ of: 'nvme', hex: '00'.repeat(512) })).toMatchObject({ health: null, celsius: null })
    expect(one({ of: 'nvme', hex: '01' })).toMatchObject({ health: null })
    expect(nvme({ celsius: -273 }).celsius).toBeNull()
  })

  it('the counters are given as they are, and only those the disk has', () => {
    expect(nvme({ errors: 12n }).numbers).toEqual({ used: 3, spare: 100, errors: 12, written: 0, moved: null, waiting: null, lost: null })
    expect(smart([[5, [3, 1]], [197, [0]]]).numbers).toEqual({ used: null, spare: null, errors: null, written: null, moved: 259, waiting: 0, lost: null })
    // One data unit of NVMe is a thousand blocks of 512 bytes.
    const b = Buffer.alloc(512)
    b.writeUInt16LE(273 + 40, 1)
    b[3] = 100
    b[4] = 10
    b.writeBigUInt64LE(1_000_000n, 48)
    expect(one({ of: 'nvme', hex: b.toString('hex') }).numbers).toMatchObject({ written: 512e9 })
  })

  it('a disk that has no serial number is not a disk that did not answer', () => {
    /** STORAGE_DEVICE_DESCRIPTOR with the places of the maker, the model and the serial number. */
    const about = (...texts: string[]): string => {
      const head = Buffer.alloc(36)
      let at = head.length
      const parts = texts.map((t, i) => {
        if (t) head.writeUInt32LE(at, [12, 16, 24][i]!)
        at += t.length + 1
        return Buffer.from(`${t}\0`, 'latin1')
      })
      return Buffer.concat([head, ...parts]).toString('hex')
    }
    const named = (hex: string | null): Answer => one({ of: 'named', hex })
    expect(named(about('Dyski', 'Model X', 'SN123'))).toEqual({ key: expect.stringMatching(/^[0-9a-f]{16}$/) as unknown, serial: true })
    expect(named(about('Dyski', 'Model X', ''))).toEqual({ key: null, serial: false })
    expect(named(about('Dyski', 'Model X', '0000 0000'))).toEqual({ key: null, serial: false })
    expect(named(null)).toEqual({ key: null, serial: null })
  })

  const smart = (attributes: [number, number[]][], failing = false, broken = false): Answer => {
    const b = Buffer.alloc(512)
    b[0] = 16
    attributes.forEach(([id, raw], i) => {
      b[2 + 12 * i] = id
      Buffer.from(raw).copy(b, 2 + 12 * i + 5)
    })
    b[511] = 256 - (b.reduce((a, x) => a + x, 0) % 256)
    if (broken) b[400] = b[400]! + 1
    return one({ of: 'smart', failing, hex: b.toString('hex') })
  }

  it('SMART: moved and unreadable places, and the temperature', () => {
    expect(smart([[5, [0]], [194, [38, 0, 20, 0, 50]], [197, [0]]])).toMatchObject({ health: 'dobry', celsius: 38 })
    expect(smart([[5, [3, 1]]])).toMatchObject({ health: 'uwaga', celsius: null, detail: expect.stringContaining('(259)') as unknown })
    expect(smart([[5, [3]], [197, [8]]]).detail).toContain('nie może odczytać (8)')
    expect(smart([[5, [0]]], true)).toMatchObject({ health: 'zly' })
  })

  it('SMART: a table with a wrong sum is not read', () => {
    expect(smart([[5, [3]], [194, [38]]], false, true)).toMatchObject({ health: 'dobry', celsius: null, detail: expect.stringContaining('Szczegółów nie podał') as unknown })
    expect(one({ of: 'smart', failing: true, hex: null })).toMatchObject({ health: 'zly', celsius: null })
  })
})

/** An event as Windows writes it as XML; a value without a name is one of an old source. */
const event = (provider: string, id: number, data: [string | null, string | number][], level = 3): string =>
  `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System><Provider Name='${provider}'/><EventID Qualifiers='0'>${id}</EventID><Version>0</Version><Level>${level}</Level><TimeCreated SystemTime='2026-12-20T08:00:00.1234567Z'/><Channel>X</Channel><Security/></System><EventData>${data.map(([n, v]) => `<Data${n === null ? '' : ` Name='${n}'`}>${v}</Data>`).join('')}</EventData></Event>`
const AT = Date.UTC(2026, 11, 20, 8, 0, 0, 123)

describe.skipIf(!able)('what delayed a start', () => {
  const delay = (id: number, data: [string | null, string | number][]) => one({ of: 'delay', xml: event('Microsoft-Windows-Diagnostics-Performance', id, data) })
  const about: [string, string | number][] = [
    ['StartTime', '2026-12-20T07:55:00.5000000Z'],
    ['NameLength', 8],
    ['Name', 'gra.exe'],
    ['FriendlyName', 'Zmyślona gra'],
    ['TotalTime', 14200],
    ['DegradationTime', 9300],
    ['Path', 'C:\\Gry\\gra.exe'],
    ['ProductName', 'Gry']
  ]

  it('names the program, its file and how much longer it took', () => {
    expect(delay(101, about).row).toEqual({ at: Date.UTC(2026, 11, 20, 7, 55, 0, 500), phase: 'start', kind: 'program', name: 'Zmyślona gra', path: 'C:\\Gry\\gra.exe', totalMs: 14200, extraMs: 9300 })
  })

  it('the number says when and what', () => {
    const of = (id: number) => delay(id, about).row as { phase: string; kind: string } | null
    expect([102, 103, 109, 201, 203, 301, 351].map((id) => [of(id)!.phase, of(id)!.kind])).toEqual([
      ['start', 'sterownik'],
      ['start', 'usluga'],
      ['start', 'urzadzenie'],
      ['zamykanie', 'program'],
      ['zamykanie', 'usluga'],
      ['usypianie', 'program'],
      ['wybudzanie', 'sterownik']
    ])
    // These three are about the whole, not about somebody.
    expect([100, 200, 300, 400].map(of)).toEqual([null, null, null, null])
  })

  it('what is missing or impossible is null, and the time of the event stands in', () => {
    expect(delay(101, [['Name', 'gra.exe'], ['TotalTime', -1], ['DegradationTime', 'dużo']]).row).toEqual({ at: AT, phase: 'start', kind: 'program', name: 'gra.exe', path: null, totalMs: null, extraMs: null })
    expect(delay(101, [['TotalTime', 5]]).row).toBeNull()
  })

  it('a part of Windows is told in our words, and a driver with the device it kept waiting', () => {
    expect(delay(107, [['Name', 'MachinePolicy'], ['TotalTime', 5]]).row).toMatchObject({ name: 'Zasady komputera ustawione przez administratora', kind: 'inne' })
    expect(delay(351, [...about, ['DeviceName', 'USB\\X'], ['DeviceFriendlyName', 'Drukarka X'], ['DeviceTotalTime', 6141]]).row).toMatchObject({ name: 'Zmyślona gra (Drukarka X)', extraMs: 9300 })
    // Every file of Windows has the product „Windows”: that names nobody.
    expect(delay(101, [['Name', 'a.exe'], ['FriendlyName', ''], ['ProductName', 'Windows']]).row).toMatchObject({ name: 'a.exe' })
  })
})

describe.skipIf(!able)('what delayed a start: whose it is and whether the log is to be believed', () => {
  const row = (id: number, data: [string | null, string | number][], at = 'delay') => one({ of: at, own: 'C:\\Konta\\Test', profiles: 'C:\\Konta', others: ['C:\\Konta\\Inne', 'D:\\Dalej\\Inne'], xml: event('Microsoft-Windows-Diagnostics-Performance', id, data) }).row
  const program = (path: string, name = 'tajne.exe', friendly = 'Tajne') => row(101, [['Name', name], ['FriendlyName', friendly], ['Path', path], ['TotalTime', 5000], ['DegradationTime', 4000]])

  const SOMEBODY = 'Program z folderu konta, którego nie da się ustalić'
  const hidden = { at: AT, phase: 'start', kind: 'program', name: 'Program innego konta Windowsa', path: null, totalMs: 5000, extraMs: 4000 }

  it('a program from the folder of another account keeps its time, not its name', () => {
    for (const path of ['C:\\Konta\\Inne\\AppData\\Local\\Tajne\\tajne.exe', 'c:\\KONTA\\inne\\tajne.exe', 'C:/Konta/Inne/tajne.exe', '\\\\?\\C:\\Konta\\Inne\\tajne.exe', '\\Device\\HarddiskVolume3\\Konta\\Inne\\tajne.exe', 'D:\\Dalej\\Inne\\tajne.exe']) expect([path, program(path)]).toEqual([path, hidden])
    // The log may have the path in place of the name, and no path at all.
    expect(row(101, [['Name', 'C:\\Konta\\Inne\\tajne.exe'], ['TotalTime', 5000], ['DegradationTime', 4000]])).toEqual(hidden)
    expect(row(351, [['Name', 'x.sys'], ['Path', 'C:\\Konta\\Inne\\x.sys'], ['DeviceFriendlyName', 'Tajne urządzenie']])).toMatchObject({ name: 'Program innego konta Windowsa', path: null })
  })

  it('the own ones, those of all accounts and those outside the folders of accounts stay as they are', () => {
    for (const path of ['C:\\Konta\\Test\\AppData\\a.exe', '\\Device\\HarddiskVolume3\\Konta\\Test\\a.exe', 'C:\\Konta\\Public\\a.exe', 'C:\\Program Files\\A\\a.exe', 'D:\\Konta\\Inne\\a.exe']) expect([path, program(path)]).toMatchObject([path, { name: 'Tajne', path }])
  })

  it('a folder of accounts that is nobody\'s for certain gives neither the name nor a verdict', () => {
    // A short name may be the own one; a path cut after the folder of an account would tell its name; an account may be gone.
    for (const path of ['C:\\Konta\\TE~1\\AppData\\Local\\Temp\\a.exe', 'C:\\Konta\\Inne', 'D:\\Dalej\\Inne', 'C:\\Konta\\Test2\\a.exe', 'C:\\Konta\\Default\\a.exe', 'C:\\Konta']) expect([path, program(path, 'Inne', '')]).toEqual([path, { ...hidden, name: SOMEBODY }])
  })

  it('a path written in another way hides the same folders', () => {
    const ways = ['\\\\?\\GLOBALROOT\\Device\\HarddiskVolume3', '\\\\localhost\\C$', '', '\\\\?\\UNC\\localhost\\C$', '\\Device\\Mup\\localhost\\C$', '\\\\.\\C:', '\\\\?\\Volume{0}']
    for (const way of ways) {
      const of = (rest: string) => [way, program(`${way}${rest}`)]
      expect(of('\\Konta\\Inne\\tajne.exe')).toEqual([way, hidden])
      expect(of('\\Konta\\Anna\\tajne.exe')).toEqual([way, { ...hidden, name: SOMEBODY }])
      // The own folder's name deeper in the folder of another account does not make it the own one.
      expect(of('\\Konta\\Inne\\Konta\\Test\\tajne.exe')).toEqual([way, hidden])
      for (const open of ['\\Konta\\Test\\a.exe', '\\Konta\\Public\\a.exe', '\\Program Files\\A\\a.exe']) expect(of(open)).toMatchObject([way, { name: 'Tajne', path: `${way}${open}` }])
    }
  })

  it('without the folder of the own account nobody is taken for it', () => {
    expect(one({ of: 'delay', own: null, profiles: 'C:\\Konta', others: [], xml: event('X', 101, [['Name', 'a.exe'], ['Path', 'C:\\Konta\\Test\\a.exe']]) }).row).toMatchObject({ name: SOMEBODY, path: null })
  })

  it('a name Windows cut is told as cut, and its path is no file', () => {
    // From a real log: „De”, „Devi” and „Devic” were one and the same program.
    expect(program('C:\\Devic', 'Devic', '')).toMatchObject({ name: 'Devic… (Windows zapisał tylko początek nazwy)', path: null, extraMs: 4000 })
    expect(program('C:\\De', 'De', '')).toMatchObject({ name: 'De… (Windows zapisał tylko początek nazwy)', path: null })
    expect(program('C:\\Gry\\gra.e', 'gra.e', '')).toMatchObject({ name: 'gra.e… (Windows zapisał tylko początek nazwy)', path: null })
    expect(program('C:\\Gry\\gra', 'gra', 'Zmyślona gra')).toMatchObject({ name: 'Zmyślona gra', path: null })
    // The beginning of the own folder or of another one: nobody knows whose.
    expect(program('C:\\Konta\\Te', 'Te', '')).toMatchObject({ name: SOMEBODY, path: null })
    // A driver or a service may have a file without an extension.
    expect(row(103, [['Name', 'usluga'], ['Path', 'C:\\Uslugi\\usluga']])).toMatchObject({ name: 'usluga', path: 'C:\\Uslugi\\usluga' })
  })

  it('a time far from that of the event is a clock gone wrong', () => {
    const at = (id: number, start: string) => (row(id, [['StartTime', start], ['Name', 'a.exe']]) as { at: number }).at
    expect(at(101, '1601-01-01T00:00:00.0000000Z')).toBe(AT)
    expect(at(101, '2099-01-01T00:00:00Z')).toBe(AT)
    expect(at(101, '2026-12-10T08:00:00Z')).toBe(AT)
    expect(at(101, '2026-12-20T07:55:00Z')).toBe(Date.UTC(2026, 11, 20, 7, 55))
    // The end of Windows is written down at its next start, which may be after a holiday.
    expect(at(201, '2026-11-20T08:00:00Z')).toBe(Date.UTC(2026, 10, 20, 8))
  })
})

describe.skipIf(!able)('reading the log of delays', () => {
  const slow = event('Microsoft-Windows-Diagnostics-Performance', 101, [['Name', 'gra.exe'], ['TotalTime', 5000]])
  const read = (then: string | null, ...events: string[]) => one({ of: 'delays', own: 'C:\\Konta\\Test', events, then }) as unknown as { rows: { name: string }[]; gaps: string[] }
  const UNREAD = ['Dziennik wydajności Windowsa jest wyłączony albo nieczytelny, więc nie wiadomo, co opóźniało start.']

  it('all of it, or an error', () => {
    expect(read(null, slow)).toMatchObject({ rows: [{ name: 'gra.exe' }], gaps: [] })
    expect(read(null)).toEqual({ rows: [], gaps: [] })
    expect(read('blad', slow).gaps).toEqual(UNREAD)
    // Windows gives a call it broke off back as an error of another kind.
    expect(read('odmowa', slow).gaps).toEqual(UNREAD)
  })

  it('a time that ran out keeps what came, and nobody knows whether there was more', () => {
    for (const then of ['czas', 'przerwane']) expect([then, read(then, slow)]).toMatchObject([then, { rows: [{ name: 'gra.exe' }], gaps: ['Pokazane są najnowsze zapisy o opóźnieniach. Wcześniejsze mogły zostać pominięte.'] }])
    // None of what came is about anybody.
    expect(read('czas', event('X', 101, []))).toEqual({ rows: [], gaps: UNREAD })
  })
})

describe.skipIf(!able)('what holds a card back', () => {
  it('a slowdown without its reason is told as such', () => {
    const held = (why: number) => one({ of: 'card', why }).row
    expect(held(0x8)).toEqual({ name: 'Karta', heat: false, power: false, slowed: true, idle: false })
    expect(held(0x8 | 0x40)).toMatchObject({ heat: true, slowed: false })
    expect(held(0x8 | 0x80)).toMatchObject({ power: true, slowed: false })
    expect(held(0x1)).toEqual({ name: 'Karta', heat: false, power: false, slowed: false, idle: true })
  })
})

describe.skipIf(!able)('reading the logs of trouble', () => {
  const NOW = AT + 86_400_000, DAY = 86_400_000
  const WHEA = 'Microsoft-Windows-WHEA-Logger'
  type Entry = { log: 'System' | 'Application'; xml: string }
  const entry = (log: Entry['log'], provider: string, id: number, data: [string | null, string][], level: number, ago: number): Entry => ({ log, xml: event(provider, id, data, level).replace('2026-12-20T08:00:00.1234567Z', new Date(NOW - ago).toISOString()) })
  const blue = (ago: number): Entry => entry('System', 'Microsoft-Windows-Kernel-Power', 41, [['BugcheckCode', '159']], 1, ago)
  const read = (events: Entry[], extra: Record<string, unknown> = {}) => one({ of: 'troubles', now: NOW, events, ...extra }) as unknown as { rows: { kind: string; at: number; fixed?: boolean; what?: string }[]; since: number; partial: { id: string; since: number }[]; gaps: string[] }

  it('a flood of one event hides no other, and says how far it reaches', () => {
    const flood = Array.from({ length: 5000 }, (_, i) => entry('System', WHEA, 17, [], 3, 1000 * (i + 1)))
    const t = read([...flood, entry('System', 'disk', 153, [[null, '\\Device\\Harddisk1\\DR1']], 3, 6 * DAY), entry('System', WHEA, 18, [], 2, 7 * DAY), entry('System', WHEA, 19, [], 3, 8 * DAY), blue(9 * DAY)])
    const kinds = t.rows.filter((r) => r.kind !== 'sprzet' || !r.fixed || r.at < NOW - DAY)
    expect(kinds.map((r) => r.kind).sort()).toEqual(['dysk', 'sprzet', 'sprzet', 'wylaczenie'])
    expect(t.rows.filter((r) => r.fixed)).toHaveLength(501)
    expect(t.partial).toEqual([{ id: 'sprzet-naprawiony', since: NOW - 500_000 }])
    expect(t.gaps).toEqual([])
    expect(t.since).toBe(NOW - 30 * DAY)
  })

  it('a source that was cut before anything it shows is one that was not read', () => {
    // The driver of a network card uses the number of a reset disk.
    const net = Array.from({ length: 600 }, (_, i) => entry('System', 'e1iexpress', 129, [[null, '\\Device\\NDMP4']], 3, 1000 * (i + 1)))
    const reset = entry('System', 'storahci', 129, [[null, '\\Device\\RaidPort0']], 3, DAY)
    expect(read([...net, reset])).toMatchObject({ rows: [], partial: [], gaps: ['Nie udało się odczytać z dziennika Windowsa zapisów o: kłopotach dysków.'] })
    expect(read([...net.slice(0, 100), reset])).toMatchObject({ rows: [{ what: 'reset' }], partial: [], gaps: [] })
  })

  it('a time that ran out after the first event is a source read in part', () => {
    expect(read([blue(5), blue(DAY)], { slow: 'Kernel-Power', after: 1 })).toMatchObject({ rows: [{ at: NOW - 5 }], partial: [{ id: 'wylaczenie', since: NOW - 5 }], gaps: [] })
  })

  it('two questions of one source: whole only since the later of the two dates', () => {
    const mended = (id: number, n: number, step: number) => Array.from({ length: n }, (_, i) => entry('System', WHEA, id, [], 3, step * (i + 1)))
    expect(read([...mended(17, 600, 1000), ...mended(19, 600, 60_000)]).partial).toEqual([{ id: 'sprzet-naprawiony', since: NOW - 500_000 }])
  })

  it('every event has exactly one question', () => {
    const all = [blue(1), entry('System', 'Display', 4101, [[null, 'x']], 3, 2), entry('System', WHEA, 1, [], 2, 3), entry('System', WHEA, 29, [], 3, 4), entry('System', WHEA, 17, [], 3, 5), entry('System', WHEA, 47, [], 3, 6), entry('System', 'Microsoft-Windows-Resource-Exhaustion-Detector', 2004, [], 3, 7), entry('System', 'disk', 153, [[null, '\\Device\\Harddisk1\\DR1']], 3, 8), entry('System', 'storahci', 129, [[null, '\\Device\\RaidPort0']], 3, 9), entry('Application', 'Application Error', 1000, [[null, 'a.exe']], 2, 10), entry('Application', 'Application Hang', 1002, [[null, 'a.exe']], 2, 11)]
    expect(read(all).rows.map((r) => NOW - r.at).sort((a, b) => a - b)).toEqual(all.map((_, i) => i + 1))
    // Not of the last month, or not in the log this source writes to.
    expect(read([entry('Application', 'Microsoft-Windows-Kernel-Power', 41, [], 1, 5), entry('System', WHEA, 1, [], 4, 5)]).rows).toEqual([])
  })

  it('the log that is shorter than a month moves the date', () => {
    expect(read([blue(5)], { oldest: { System: NOW - 3 * DAY } }).since).toBe(NOW - 3 * DAY)
  })

  it('one source that does not read is named, and the others stay', () => {
    const t = read([blue(5), entry('Application', 'Application Error', 1000, [[null, 'a.exe']], 2, 10)], { fails: 'EventID=1000' })
    expect(t.rows.map((r) => r.kind)).toEqual(['wylaczenie'])
    expect(t.gaps).toEqual(['Nie udało się odczytać z dziennika Windowsa zapisów o: awariach programów.'])
    expect(read([blue(5)], { fails: 'EventID' }).gaps).toHaveLength(1)
    // Broken off before the first event: nothing is known about it either.
    expect(read([blue(5)], { slow: 'EventID=41' })).toMatchObject({ partial: [], gaps: [expect.stringContaining('nagłych wyłączeniach')] })
  })

  it('entries nobody can read are counted', () => {
    expect(read([blue(5)], { broken: 3 }).gaps).toEqual(['Części zapisów w dzienniku Windowsa nie da się odczytać: 3.'])
  })
})

describe.skipIf(!able)('what went wrong', () => {
  const trouble = (provider: string, id: number, data: [string | null, string | number][], level = 3) => one({ of: 'trouble', xml: event(provider, id, data, level) }).row

  it('a crash by names and by places', () => {
    const names = ['AppName', 'AppVersion', 'AppTimeStamp', 'ModuleName', 'ModuleVersion', 'ModuleTimeStamp', 'ExceptionCode', 'FaultingOffset', 'ProcessId', 'ProcessCreationTime', 'AppPath', 'ModulePath']
    const values = ['gra.exe', '1.0', '5f', 'karta.dll', '2.0', '5e', 'c0000005', '00001', '0x1f', '0x1', 'C:\\Gry\\gra.exe', 'C:\\Gry\\karta.dll']
    const row = { at: AT, kind: 'awaria', program: 'gra.exe', path: 'C:\\Gry\\gra.exe', module: 'karta.dll' }
    expect(trouble('Application Error', 1000, values.map((v, i) => [names[i]!, v]))).toEqual(row)
    expect(trouble('Application Error', 1000, values.map((v) => [null, v]))).toEqual(row)
    expect(trouble('Application Error', 1000, [[null, 'gra.exe'], [null, ''], [null, ''], [null, 'unknown']])).toMatchObject({ module: null, path: null })
  })

  it('a program that stopped answering', () => {
    expect(trouble('Application Hang', 1002, ['gra.exe', '1.0', '1f', '01d', '4294967295', 'C:\\Gry\\gra.exe'].map((v) => [null, v]))).toEqual({ at: AT, kind: 'zawieszenie', program: 'gra.exe', path: 'C:\\Gry\\gra.exe' })
  })

  it('a sudden end: the code of a blue screen, the button and sleep', () => {
    const end = (code: number, pressed: number, extra: [string, string | number][] = []) => trouble('Microsoft-Windows-Kernel-Power', 41, [['BugcheckCode', code], ['SleepInProgress', 0], ['PowerButtonTimestamp', pressed], ...extra], 1)
    expect(end(159, 0)).toEqual({ at: AT, kind: 'wylaczenie', stopCode: 159, button: false, sleeping: false })
    expect(end(0, 133_000_000_000)).toMatchObject({ stopCode: 0, button: true })
    expect(end(0, 0, [['LongPowerButtonPressDetected', 'true']])).toMatchObject({ button: true })
    expect(trouble('Microsoft-Windows-Kernel-Power', 41, [['SleepInProgress', 'true']], 1)).toMatchObject({ sleeping: true })
    expect(trouble('Microsoft-Windows-Kernel-Power', 41, [['SleepInProgress', 4]], 1)).toMatchObject({ sleeping: true })
    expect(trouble('Microsoft-Windows-Kernel-Power', 41, [], 1)).toEqual({ at: AT, kind: 'wylaczenie', stopCode: null, button: null, sleeping: null })
  })

  it('the card, the hardware and the memory', () => {
    expect(trouble('Display', 4101, [[null, 'nvlddmkm'], [null, '']])).toEqual({ at: AT, kind: 'karta', driver: 'nvlddmkm' })
    expect([1, 2, 3, 4].map((level) => trouble('Microsoft-Windows-WHEA-Logger', 18, [], level))).toEqual([{ at: AT, kind: 'sprzet', fixed: false }, { at: AT, kind: 'sprzet', fixed: false }, { at: AT, kind: 'sprzet', fixed: true }, null])
    expect(trouble('Microsoft-Windows-WHEA-Logger', 29, [])).toMatchObject({ fixed: false })
    // As Windows Server 2025 writes it: the tags of the pool come first and have names too, and the places nobody took are empty.
    const process = (n: number, name: string, charge: number): string => `<Process_${n}><Name>${name}</Name><ID>5</ID><CommitCharge>${charge}</CommitCharge><HandleCount>7</HandleCount></Process_${n}>`
    const memory = (...all: [string, number][]): unknown => {
      const xml = event('Microsoft-Windows-Resource-Exhaustion-Detector', 2004, []).replace('<EventData></EventData>', `<UserData><MemoryExhaustionInfo><SystemInfo><SystemCommitCharge>1</SystemCommitCharge></SystemInfo><PagedPoolInfo><Tag_1><Name>CM31</Name><PoolUsed>4096</PoolUsed></Tag_1></PagedPoolInfo><ProcessInfo>${all.map(([n, c], i) => process(i + 1, n, c)).join('')}</ProcessInfo></MemoryExhaustionInfo></UserData>`)
      expect(xml).toContain('<UserData>')
      return one({ of: 'trouble', xml }).row
    }
    expect(memory(['a.exe', 9000], ['b.exe', 8000], ['c.exe', 7000], ['d.exe', 6000])).toEqual({ at: AT, kind: 'pamiec', programs: [{ name: 'a.exe', bytes: 9000 }, { name: 'b.exe', bytes: 8000 }, { name: 'c.exe', bytes: 7000 }] })
    expect((memory(['a'.repeat(200_000), 9000]) as { programs: { name: string }[] }).programs[0]!.name).toHaveLength(1024)
    expect(memory(['a.exe', 9000], ['', 0])).toMatchObject({ programs: [{ name: 'a.exe', bytes: 9000 }] })
  })

  it('a disk only when a disk wrote it: the clock and the card use the same numbers', () => {
    expect(trouble('disk', 153, [[null, '\\Device\\Harddisk2\\DR2'], [null, '0x1']])).toEqual({ at: AT, kind: 'dysk', what: 'powtorka', disk: 2, driver: 'disk' })
    expect(trouble('stornvme', 129, [[null, '\\Device\\RaidPort0']])).toEqual({ at: AT, kind: 'dysk', what: 'reset', disk: null, driver: 'stornvme' })
    expect(trouble('Microsoft-Windows-Time-Service', 129, [['DomainPeer', 'x']])).toBeNull()
    expect(trouble('nvlddmkm', 153, [[null, '\\Device\\Video3']])).toBeNull()
    // Drivers of the network name their devices the same way.
    expect(trouble('e1iexpress', 129, [[null, '\\Device\\NDMP4'], [null, 'Karta sieciowa']])).toBeNull()
    for (const device of ['RaidPort12', 'Scsi\\stary1', 'Ide\\IdePort0', 'Harddisk0\\DR0']) expect(trouble('iaStorVD', 129, [[null, `\\Device\\${device}`]])).toMatchObject({ what: 'reset', driver: 'iaStorVD' })
  })

  it('text of a program in its event is only text, and what is not an event is refused', () => {
    expect(trouble('Application Error', 1000, [[null, '&lt;b&gt;gra&lt;/b&gt;'], [null, '&#x2;']])).toMatchObject({ program: '<b>gra</b>' })
    expect(one({ of: 'trouble', xml: '<Event/>' }).error).toBeTruthy()
    expect(one({ of: 'trouble', xml: 'nie xml' }).error).toBeTruthy()
    expect(one({ of: 'trouble', xml: `<!DOCTYPE x [<!ENTITY a 'b'>]>${event('Display', 4101, [])}` }).error).toBeTruthy()
  })
})

describe.skipIf(!able)('the table of the firmware', () => {
  /** One structure of SMBIOS: type, its length, a handle, the fields, then the texts. */
  const structure = (type: number, length: number, fill: (b: Buffer) => void, texts: string[] = []): Buffer => {
    const b = Buffer.alloc(length)
    b[0] = type
    b[1] = length
    fill(b)
    return Buffer.concat([b, Buffer.from(texts.length ? texts.map((t) => `${t}\0`).join('') : '\0', 'latin1'), Buffer.alloc(1)])
  }
  const module = (o: { mb?: number; kind?: number; declared?: number; running?: number; large?: number; length?: number }): Buffer =>
    structure(17, o.length ?? 92, (b) => {
      b.writeUInt16LE(o.large ? 0x7fff : (o.mb ?? 8192), 0x0c)
      if (o.large) b.writeUInt32LE(o.large, 0x1c)
      b[0x10] = 1
      b[0x12] = o.kind ?? 0x1a
      b.writeUInt16LE(Math.min(o.declared ?? 3200, 0xffff), 0x15)
      if (b.length > 0x22) b.writeUInt16LE(Math.min(o.running ?? 2133, 0xffff), 0x20)
      if (b.length > 0x5b) {
        b.writeUInt32LE(o.declared ?? 0, 0x54)
        b.writeUInt32LE(o.running ?? 0, 0x58)
      }
    }, ['DIMM 0', 'BANK 0'])
  const bios = (date: string): Buffer => structure(0, 24, (b) => b.set([1, 2, 0, 0, 3], 4), ['Producent', '1.40', date])
  const array = (slots: number, use = 3): Buffer => structure(16, 23, (b) => { b[5] = use; b.writeUInt16LE(slots, 0x0d) })
  const read = (...parts: Buffer[]) => one({ of: 'firmware', hex: Buffer.concat([...parts, structure(127, 4, () => {})]).toString('hex') })

  it('the modules, the places for them and the date of the BIOS', () => {
    expect(read(bios('05/14/2023'), array(4), module({}), module({ mb: 0 }), module({}))).toEqual({ modules: [1, 2].map(() => ({ bytes: 8 * 1024 ** 3, declared: 3200, running: 2133, place: 'DIMM 0' })), slots: 4, date: '2023-05-14', version: '1.40' })
  })

  it('large modules, large speeds and a short old structure', () => {
    expect(read(module({ large: 65536 })).modules).toMatchObject([{ bytes: 64 * 1024 ** 3 }])
    expect(read(module({ declared: 70_000, running: 66_000 })).modules).toMatchObject([{ declared: 70_000, running: 66_000 }])
    expect(read(module({ declared: 0, length: 27 })).modules).toMatchObject([{ declared: null, running: null }])
  })

  it('the chip of the BIOS and an array of a card are not memory; a broken table ends the reading', () => {
    expect(read(module({ kind: 0x09 }), array(8, 4))).toMatchObject({ modules: [], slots: null, date: null })
    expect(read(bios('kiedyś')).date).toBeNull()
    expect(one({ of: 'firmware', hex: '11ff0000' })).toMatchObject({ modules: [] })
    expect(one({ of: 'firmware', hex: '' })).toMatchObject({ modules: [] })
  })
})

describe('places of the autostart', () => {
  // The service has its own small table, because the lists of the agent are not built into it.
  it('are the same in the service as in the agent, in the same order', () => {
    const agent = readFileSync('helper/src/Inventory/StartupList.cs', 'utf8')
    const service = readFileSync('helper/src/Service/Slow/StartupEntries.cs', 'utf8')
    const theirs = [...agent.matchAll(/new StartupPlace\("([^"]+)", (true|false), RegistryView\.Registry(\d+), (Run|null), "([^"]+)"\)/g)].map((m) => ({ source: m[1], machine: m[2] === 'true', narrow: m[3] === '32', folder: m[4] === 'null', approved: m[5] }))
    const ours = [...service.matchAll(/new StartupPlaceOf\("([^"]+)", RawKey\.(User|Machine), (.+?), "([^"]+)"\)/g)].map((m) => ({ source: m[1], machine: m[2] === 'Machine', narrow: m[3]!.includes('WOW6432Node'), folder: m[3] === 'null', approved: m[4] }))
    expect(theirs).toHaveLength(5)
    expect(ours).toEqual(theirs)
    const run = 'Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\'
    expect(agent).toContain(`"${run}Run"`)
    expect(agent).toContain(`"${run}Explorer\\\\StartupApproved\\\\"`)
    expect(service).toContain(`const string Current = "${run}"`)
  })
})

describe.skipIf(!able)('which process may be ended', () => {
  const WIN = 'C:\\Windows'
  type Facts = { name?: string; program?: string | null; pid?: number; session?: number; ours?: boolean; critical?: boolean; shielded?: boolean; services?: string[]; publisher?: string; version?: string; package?: string; network?: boolean; unread?: boolean; allowed?: boolean; judgedAgain?: boolean }
  const judge = (f: Facts): { endable: string; why: string | null; askable: boolean; code: string } => {
    const r = one({ of: 'process', name: String(f.program).split('\\').pop(), pid: 100, session: 1, allowed: true, ...f, windows: WIN })
    if (r.error) throw new Error(r.error)
    return r as unknown as { endable: string; why: string | null; askable: boolean; code: string }
  }
  /** Every sentence is a whole one: a capital at the beginning, a full stop at the end. */
  const never = (f: Facts, word: string): void => {
    const r = judge(f)
    expect({ ...f, ...r }).toMatchObject({ endable: 'nie', why: expect.stringMatching(/^[A-ZŻ].*\.$/) as unknown })
    expect(r.why).toContain(word)
  }

  it('a program of the user, also one from the folder of Windows', () => {
    for (const program of ['C:\\Program Files\\App\\app.exe', `${WIN}\\System32\\notepad.exe`, `${WIN}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`, `${WIN}\\SysWOW64\\wscript.exe`, `${WIN}\\System32\\mmc.exe`]) {
      expect(judge({ program })).toMatchObject({ endable: 'tak', why: null, askable: true })
      expect(judge({ program, allowed: false })).toMatchObject({ endable: 'zgoda', why: expect.stringContaining('zgod') as unknown, askable: true })
    }
    // A worker of a service, on Windows' own account: not a part of Windows.
    expect(judge({ program: 'C:\\Program Files\\App\\worker.exe', session: 0, allowed: false }).endable).toBe('zgoda')
  })

  it('never the shell, the session and the logon, in any letters', () => {
    const names = ['csrss', 'wininit', 'winlogon', 'services', 'lsass', 'lsaiso', 'smss', 'svchost', 'dwm', 'fontdrvhost', 'sihost', 'ctfmon', 'taskhostw', 'LogonUI', 'userinit', 'consent', 'RuntimeBroker', 'ApplicationFrameHost', 'ShellHost', 'conhost', 'rdpclip', 'AtBroker', 'audiodg', 'atieclxx']
    for (const n of names) never({ program: `${WIN}\\System32\\${n}.exe` }, 'Windowsa')
    never({ program: `${WIN}\\explorer.exe` }, 'Windowsa')
    never({ program: `c:\\WINDOWS\\EXPLORER.EXE` }, 'Windowsa')
    for (const n of ['StartMenuExperienceHost', 'ShellExperienceHost', 'SearchHost', 'SearchApp', 'TextInputHost', 'LockApp']) never({ program: `${WIN}\\SystemApps\\${n}_cw5n1h2txyewy\\${n}.exe` }, 'Windowsa')
    // Windows did not say where it lies: the name is enough to leave it alone.
    never({ name: 'csrss.exe', program: null }, 'Windowsa')
  })

  it('only the name of such a part does not make one', () => {
    for (const program of ['C:\\Users\\Test\\AppData\\Local\\Temp\\csrss.exe', 'C:\\WindowsApp\\explorer.exe', 'D:\\Windows\\System32\\lsass.exe']) expect({ program, ...judge({ program }) }).toMatchObject({ endable: 'tak' })
  })

  it('never the kernel, what works in the background of Windows, and what nobody can name', () => {
    never({ name: 'System', program: null, pid: 4, session: 0 }, 'jądro')
    for (const name of ['Registry', 'Memory Compression', 'Secure System']) never({ name, program: null, session: 0 }, 'jądro')
    never({ program: `${WIN}\\System32\\WUDFHost.exe`, session: 0 }, 'Windowsa')
    never({ program: `${WIN}\\System32\\nowy skladnik.exe`, session: 0, allowed: false }, 'Windowsa')
    never({ name: 'vmmemWSL', program: null }, 'nie wiadomo')
  })

  it('never a part of a driver, also one with an icon beside the clock', () => {
    for (const n of ['nv_dispi.inf_amd64_0123456789abcdef\\Display.NvContainer\\NVDisplay.Container.exe', 'cui_dch.inf_amd64_0123456789abcdef\\igfxEM.exe']) for (const session of [0, 1]) never({ program: `${WIN}\\System32\\DriverStore\\FileRepository\\${n}`, session }, 'sterownik')
    expect(judge({ program: 'D:\\Kopia\\System32\\DriverStore\\a.exe' }).endable).toBe('tak')
  })

  it('never one whose maker nobody could read, and a part of Windows is still called one', () => {
    const program = 'C:\\Program Files\\App\\app.exe'
    for (const allowed of [true, false]) {
      never({ program, unread: true, allowed }, 'nie wiadomo, czy to zabezpieczenia')
      expect(judge({ program, unread: true, allowed })).toMatchObject({ askable: false, code: 'zajete' })
    }
    expect(judge({ program: 'C:\\Program Files\\Tailscale\\tailscale-ipn.exe', unread: true })).toMatchObject({ endable: 'nie', askable: false, code: 'zajete' })
    never({ program: `${WIN}\\System32\\csrss.exe`, unread: true }, 'To część Windowsa')
    expect(judge({ program: `${WIN}\\System32\\csrss.exe`, unread: true }).code).toBe('odmowa')
    never({ program, unread: true, services: ['Usługa Żółwia'] }, 'usługi „Usługa Żółwia”')
  })

  it('of another account and with a file only that one may read: Windows asks, and the service has the last word', () => {
    const theirs = { program: 'C:\\Users\\Test\\AppData\\Local\\App\\app.exe', unread: true, judgedAgain: true }
    expect(judge({ ...theirs, allowed: false })).toMatchObject({ endable: 'zgoda', why: expect.stringContaining('zgod') as unknown, askable: true })
    // With the right to end it nobody would look at it again.
    expect(judge({ ...theirs, allowed: true })).toMatchObject({ endable: 'nie', code: 'zajete' })
    expect(judge({ ...theirs, allowed: false, judgedAgain: false })).toMatchObject({ endable: 'nie', code: 'zajete' })
    for (const program of ['C:\\Program Files\\ESET\\ESET Security\\egui.exe', `${WIN}\\System32\\csrss.exe`]) expect(judge({ ...theirs, program, allowed: false }).endable).toBe('nie')
  })

  it('from a network and with more rights than this account has: never, and the reason is the network', () => {
    for (const unread of [true, false]) for (const judgedAgain of [true, false]) never({ program: '\\\\nas\\apps\\tool.exe', network: true, allowed: false, unread, judgedAgain }, 'z sieci')
    expect(judge({ program: '\\\\nas\\apps\\tool.exe', network: true })).toMatchObject({ endable: 'tak' })
  })

  it('a part of Windows outside its folder is one by its version, when it works in the background', () => {
    const setup = { program: 'C:\\$WINDOWS.~BT\\Sources\\SetupHost.exe', publisher: 'Microsoft Corporation', version: '10.0.26100.1 (WinBuild.160101.0800)' }
    for (const allowed of [true, false]) never({ ...setup, session: 0, allowed }, 'To część Windowsa, która działa w tle')
    expect(judge({ ...setup, session: 1 }).endable).toBe('tak')
    expect(judge({ ...setup, version: '10.0.1.1', session: 0, allowed: false }).endable).toBe('zgoda')
  })

  it('an app of a package whose file nobody may read is an ordinary program, unless its name is one of security', () => {
    const game = { program: 'C:\\XboxGames\\Gra\\Content\\Gra.exe', unread: true }
    expect(judge(game)).toMatchObject({ endable: 'nie', code: 'zajete' })
    for (const p of ['Studio.Gra_1.0.0.0_x64__0123456789abc', '1234ABCD.EuropejskaGra_1.0.0.0_x64__0123456789abc', 'Studio.NieMcAfee_1_x64__0']) expect({ p, ...judge({ ...game, package: p }) }).toMatchObject({ endable: 'tak', why: null })
    for (const p of ['5A894077.McAfeeSecurity_2.1.0.0_x64__0123456789abc', 'ESET.Aplikacja_1.0.0.0_x64__0', 'TrendMicro.App_1.0.0.0_x64__0', 'microsoft.sechealthui_1000.1.0.0_x64__8wekyb3d8bbwe', 'Microsoft.6365217CE6EB4_1.0.0.0_x64__8wekyb3d8bbwe']) never({ ...game, package: p }, 'zabezpieczeń')
    // The other lists still count.
    expect(judge({ program: 'C:\\Program Files\\Tailscale\\a.exe', unread: true, package: 'A.B_1_x64__0' })).toMatchObject({ endable: 'nie', askable: true })
  })

  it('never what Windows itself guards, whoever it belongs to', () => {
    const program = 'C:\\Program Files\\App\\app.exe'
    never({ program, critical: true }, 'Windows')
    never({ program, shielded: true }, 'Windows')
  })

  it('never this program, wherever it lies', () => {
    for (const n of ['RegulatedSpace.exe', 'rs-agent.exe', 'rs-service.exe', 'rs-admin.exe', 'rs-setup.exe']) never({ program: `C:\\Users\\Test\\AppData\\Local\\Programs\\RegulatedSpace\\${n}` }, 'RegulatedSpace')
    never({ program: 'C:\\dev\\electron.exe', ours: true }, 'RegulatedSpace')
  })

  it('a service is named, because it is stopped elsewhere', () => {
    const program = 'C:\\Program Files\\App\\service.exe'
    never({ program, session: 0, services: ['Usługa Żółwia'] }, 'usługi „Usługa Żółwia”')
    never({ program: `${WIN}\\System32\\svchost.exe`, session: 0, services: ['A', 'B', 'C', 'D', 'E'] }, '„A”, „B”, „C” i jeszcze 2')
    never({ program: `${WIN}\\System32\\svchost.exe`, session: 0, services: ['A', 'B'] }, '„A” i „B”')
    expect(judge({ program, services: ['A'] }).askable).toBe(false)
  })

  it('security never, another protected program may only be asked to close', () => {
    const security = judge({ program: 'C:\\Program Files\\ESET\\ESET Security\\egui.exe' })
    expect(security).toMatchObject({ endable: 'nie', askable: false, why: expect.stringContaining('zabezpiecze') as unknown })
    for (const n of ['smartscreen.exe', 'SecurityHealthHost.exe', 'SecurityHealthSystray.exe', 'SecHealthUI.exe']) expect({ n, ...judge({ program: `${WIN}\\System32\\${n}` }) }).toMatchObject({ endable: 'nie', askable: false, why: expect.stringContaining('zabezpiecze') as unknown })
    expect(judge({ program: 'C:\\x\\a.exe', publisher: 'Malwarebytes' })).toMatchObject({ endable: 'nie', askable: false })
    for (const program of ['C:\\Program Files\\Riot Vanguard\\vgtray.exe', 'C:\\Program Files\\Tailscale\\tailscale-ipn.exe', 'C:\\Users\\Test\\AppData\\Local\\Microsoft\\OneDrive\\OneDrive.exe', 'C:\\Program Files\\ArgusMonitor\\ArgusMonitor.exe']) {
      for (const allowed of [true, false]) expect({ program, ...judge({ program, allowed }) }).toMatchObject({ endable: 'nie', askable: true, why: expect.stringContaining('poprosić o zamknięcie') as unknown })
    }
    // What nobody may end is not asked either, protected program or not.
    expect(judge({ program: 'C:\\Program Files\\Tailscale\\tailscaled.exe', services: ['Tailscale'], session: 0 }).askable).toBe(false)
    expect(judge({ program: `${WIN}\\explorer.exe` }).askable).toBe(false)
  })
})

describe.skipIf(!able)('the page of add-ons of a browser', () => {
  const page = (where: string, profile: string): Answer => one({ of: 'browser', where, profile, home: 'C:\\Users\\Test\\Profile' })

  it('has one address for each browser and takes only the name of a folder', () => {
    expect(page('chrome', 'Profile 1')).toEqual({ program: 'chrome.exe', address: 'chrome://extensions', arguments: '--profile-directory="Profile 1" chrome://extensions' })
    expect(page('edge', 'Default')).toEqual({ program: 'msedge.exe', address: 'edge://extensions', arguments: '--profile-directory="Default" edge://extensions' })
    expect(page('firefox', 'ab12.default-release')).toEqual({ program: 'firefox.exe', address: 'about:addons', arguments: '-profile "C:\\Users\\Test\\Profile\\ab12.default-release" about:addons' })
  })

  it('refuses every name that could be more than a folder', () => {
    for (const profile of ['', '.', '..', 'a\\b', 'a/b', 'C:', 'a"b', 'Default" --load-extension="C:\\x', 'a\nb', '%APPDATA%', 'a:b', 'a*', ' ', 'a.', 'a ', 'x'.repeat(200)]) expect([profile, page('chrome', profile).error]).toEqual([profile, expect.any(String)])
    for (const where of ['', 'opera', 'chrome.exe', 'CHROME']) expect(page(where, 'Default').error).toBeTruthy()
  })
})

describe.skipIf(!able)('the library of an add-on of .NET', () => {
  const path = (uri: string | null): unknown => one({ of: 'uri', uri }).path

  it('is the file its address names', () => {
    expect(path('file:///C:/Program Files/Żółw/a b.dll')).toBe('C:\\Program Files\\Żółw\\a b.dll')
    expect(path('file:///C:/Program%20Files/%C5%BB%C3%B3%C5%82w/50%25%23.dll')).toBe('C:\\Program Files\\Żółw\\50%#.dll')
    expect(path('FILE:///c:/x/100%.dll')).toBe('c:\\x\\100%.dll')
  })

  it('is unknown when the address leads to a network or is no address', () => {
    for (const uri of [null, '', 'C:\\a.dll', 'file://server/share/a.dll', 'file:////server/share/a.dll', 'http://x/a.dll', 'file:///C:', 'file:///a/b.dll']) expect([uri, path(uri)]).toEqual([uri, null])
  })
})

/** helper/src/Common/ServiceFollow.cs on a made-up service (100 = its process before, 200 = started again): tests/slow-cli/Computer.cs. */
describe.skipIf(!able)('what a change of a service still has to do with the service', () => {
  const follow = (q: Record<string, unknown>): Answer => one({ of: 'follow', ...q })
  const STILL = 'Usługa nadal działa. Zatrzyma się najpóźniej przy ponownym uruchomieniu komputera.'

  it('„Cofnij” in the middle of a stop: not stopped any more, or started again, and never a sentence that is not true', () => {
    // Before the order: the same process goes on.
    expect(follow({ stop: [['undo'], ['order', 'down']] })).toMatchObject({ did: ['stop'], pid: 100, answer: 'undone', said: null, state: 'undone', listed: null })
    // „Cofnij” saw it running, and only then the order came.
    expect(follow({ stop: [['undo', 'order', 'down']], start: [['up']] })).toMatchObject({ did: ['stop', 'start'], pid: 200, answer: 'undone', said: null, state: 'undone', listed: null, due: false })
    // The order was there first, and it is still stopping.
    expect(follow({ stop: [['order'], ['undo'], ['down']], start: [['down'], ['up']] })).toMatchObject({ did: ['stop', 'start'], pid: 200, answer: 'undone', said: null, state: 'undone', listed: null })
    // And when it does not start again, both say so.
    expect(follow({ stop: [['order'], ['undo']], start: [['down']] })).toMatchObject({ pid: 0, said: 'Start usługi jest przywrócony. Nie ruszyła.', listed: 'Start usługi jest przywrócony. Nie ruszyła.', due: true })
  })

  it('an older „Cofnij” does not start the service against the new change', () => {
    expect(follow({ stop: [['order', 'down']] })).toMatchObject({ older: false, did: ['stop'], pid: 0 })
  })

  it('what came of it is written into the entry as it is by then, not over it', () => {
    expect(follow({ stop: [['admin', 'order', 'down']] })).toMatchObject({ state: 'active', listed: null, ticket: 'nowy' })
  })

  it('a stop that did not work is said as long as the same process runs', () => {
    expect(follow({ stop: [['order']] })).toMatchObject({ said: 'Nadal działa. Zmiana jej startu jest zapisana.', listed: 'Nadal działa. Zmiana jej startu jest zapisana.' })
    expect(follow({ stop: [['order']], then: ['down'] })).toMatchObject({ state: 'active', listed: null })
    expect(follow({ stop: [['order']], then: ['down', 'up'] })).toMatchObject({ state: 'active', listed: null })
    // Broken off right after the change itself.
    expect(follow({ run: false })).toMatchObject({ state: 'active', listed: STILL })
    expect(follow({ run: false, then: ['down'] })).toMatchObject({ listed: null })
    // One that is not to be stopped, or did not run, has nothing to say.
    expect(follow({ stopNow: false })).toMatchObject({ did: [], listed: null })
    expect(follow({ pid: 0 })).toMatchObject({ did: [], listed: null })
    // Never made, although it was meant to be.
    expect(follow({ run: false, state: 'undone' })).toMatchObject({ listed: null })
  })

  it('a „Cofnij” broken off says the service does not run yet, until it does', () => {
    const before = { stop: [['order', 'down']] }
    const yet = expect.stringMatching(/^Start usługi jest przywrócony\. Usługa jeszcze nie działa\./) as unknown
    expect(follow({ ...before, then: ['undo'] })).toMatchObject({ state: 'undone', due: true, listed: yet })
    expect(follow({ ...before, then: ['undo', 'look'] })).toMatchObject({ due: true, listed: yet })
    expect(follow({ ...before, start: [['up']], then: ['undo', 'follow'] })).toMatchObject({ did: ['stop', 'start'], due: false, listed: null })
    // Somebody else has started it, so a later stop is not ours.
    expect(follow({ ...before, then: ['undo', 'up', 'look', 'down'] })).toMatchObject({ due: false, listed: null })
    expect(follow({ pid: 0, then: ['undo'] })).toMatchObject({ state: 'undone', due: false, listed: null })
  })

  it('what „Cofnij” still owes the service ends with the service, with another start of it and with this run of Windows', () => {
    const failed = { stop: [['order', 'down']], start: [['down']] }
    expect(follow({ ...failed, then: ['undo', 'follow', 'look'] })).toMatchObject({ due: true, listed: 'Start usługi jest przywrócony. Nie ruszyła.' })
    for (const later of ['gone', 'off', 'restart']) {
      expect([later, follow({ ...failed, then: ['undo', 'follow', later, 'look'] })]).toMatchObject([later, { state: 'undone', due: false, listed: null }])
      expect([later, follow({ ...failed, then: ['undo', later, 'look'] })]).toMatchObject([later, { state: 'undone', due: false, listed: null }])
    }
    // Prepared for a consent nobody gave: the same.
    expect(follow({ ...failed, then: ['prepare', 'look'] })).toMatchObject({ state: 'active', due: true })
    expect(follow({ ...failed, then: ['prepare', 'restart', 'look'] })).toMatchObject({ state: 'active', due: false })
    // One only stopped had no start to put back, so another start of it says nothing.
    const only = { ...failed, kind: 'stop' }
    expect(follow({ ...only, then: ['undo', 'follow', 'off', 'look'] })).toMatchObject({ due: true, listed: 'Nie ruszyła.' })
    for (const later of ['gone', 'restart']) expect([later, follow({ ...only, then: ['undo', 'follow', later, 'look'] })]).toMatchObject([later, { due: false, listed: null }])
  })

  it('a service that has taken the order and says nothing may still stop after „Cofnij”: then it is started again, or the list says it stands', () => {
    const yet = expect.stringContaining('Usługa jeszcze nie działa.') as unknown
    for (const kind of ['service', 'stop']) {
      const deaf = { kind, stop: [['deaf']] }
      // It comes back while „Cofnij” is at it, or was in the middle of the order when „Cofnij” came.
      for (const q of [{ ...deaf, then: ['undo', 'follow'] }, { kind, stop: [['undo', 'deaf']] }])
        expect([kind, follow({ ...q, start: [['down'], ['up']] })]).toMatchObject([kind, { did: ['stop', 'start'], pid: 200, state: 'undone', due: false, listed: null }])
      // Later. As long as it runs there is nothing to say, and nothing at all if it never stops.
      for (const then of [['undo'], ['undo', 'follow']]) {
        expect([kind, follow({ ...deaf, then: [...then, 'look'] })]).toMatchObject([kind, { pid: 100, state: 'undone', listed: null }])
        expect([kind, follow({ ...deaf, then: [...then, 'look', 'down', 'look'] })]).toMatchObject([kind, { pid: 0, state: 'undone', due: true, listed: yet }])
        // Another process has never heard of the order.
        expect([kind, follow({ ...deaf, then: [...then, 'up', 'look', 'down', 'look'] })]).toMatchObject([kind, { state: 'undone', due: false, listed: null }])
      }
    }
    // One that did not take the order goes on as if nobody had asked: „Cofnij” waits for nothing, and a later stop is not ours.
    expect(follow({ stop: [[]], then: ['undo', 'follow', 'look', 'down', 'look'] })).toMatchObject({ did: ['stop'], state: 'undone', due: false, listed: null })
    // The one that runs after the order is another one already.
    expect(follow({ stop: [['deaf', 'up']], then: ['undo', 'follow'] })).toMatchObject({ did: ['stop'], pid: 200, due: false, listed: null })
  })

  it('one only stopped: „Cofnij” starts it, and when there is nothing to undo the list says why', () => {
    const only = { kind: 'stop', stop: [['order', 'down']] }
    expect(follow(only)).toMatchObject({ answer: 'active', said: null, state: 'active', listed: null, dropped: false })
    expect(follow({ ...only, start: [['up']], then: ['look', 'undo', 'follow'] })).toMatchObject({ pid: 200, state: 'undone', listed: null })
    expect(follow({ ...only, then: ['up', 'look', 'down', 'look'] })).toMatchObject({ state: 'changed-elsewhere', listed: 'Usługa znowu działa, więc nie ma czego cofać.' })
    expect(follow({ ...only, then: ['restart', 'look'] })).toMatchObject({ state: 'changed-elsewhere', listed: 'Od tego czasu komputer uruchomiono ponownie i usługa rusza według swoich ustawień, więc nie ma czego cofać.' })
    expect(follow({ ...only, then: ['gone', 'look'] })).toMatchObject({ state: 'changed-elsewhere', listed: 'Tej usługi już nie ma, więc nie ma czego cofać.' })
    // It has taken the order and hangs: the same process is not a new start.
    expect(follow({ kind: 'stop', stop: [['order']], then: ['look'] })).toMatchObject({ dropped: false, state: 'active', listed: 'Nadal działa.' })
    // Broken off before anybody knew. A start of Windows from its sleep would not stop it, so nothing is promised.
    expect(follow({ kind: 'stop', run: false })).toMatchObject({ state: 'active', listed: 'Usługa nadal działa.' })
    // Refused: nothing has happened, so there is no entry.
    expect(follow({ kind: 'stop', stop: [[]] })).toMatchObject({ dropped: true, state: null, said: 'Nadal działa.' })
  })
})

it.skipIf(!able)('questions to a slow Windows: one at a time on one thread, those who come meanwhile share the next, a change nobody waits for is never made, and a number gives no answer from before a change', () => {
  expect(one({ of: 'one by one' })).toEqual({
    early: 'Reading',
    shared: true,
    same: true,
    withdrawn: true,
    behindChange: true,
    late: 'Here',
    found: 'first',
    next: 'Here',
    fresh: 'second',
    since: 'Here',
    back: 'since',
    last: 'Here',
    lateWithdrawn: false,
    ran: ['first', 'second', 'change after all', 'since'],
    threads: 1,
    broken: 'Here',
    trouble: 'WMI',
    silent: 'Silent',
    behind: 'Silent',
    quick: true,
    after: 'Here',
    old: 'Here new'
  })
})

describe.skipIf(!able)('a refresh rate written in two ways', () => {
  const rates = (now: number, meant: number, other: number, listed: number[] = []): Answer => one({ of: 'rates', now, meant, other, listed })

  it('59 and 60 are the same rate, unless both are meant', () => {
    expect(rates(60, 60, 144).still).toBe(true)
    expect(rates(59, 60, 144).still).toBe(true)
    expect(rates(120, 60, 144).still).toBe(false)
    expect(rates(59, 60, 59).still).toBe(false)
    expect(rates(60, 60, 59).still).toBe(true)
  })

  it('finds the rate on the list of today', () => {
    expect(rates(0, 60, 0, [144, 60, 59]).of).toBe(60)
    expect(rates(0, 60, 0, [144, 59]).of).toBe(59)
    expect(rates(0, 60, 0, [144, 120]).of).toBe(60)
  })
})

describe.skipIf(!able)('hibernation: what is remembered and the way back', () => {
  const text = (file: boolean, type: number, percent: number): unknown => one({ of: 'hibernation', file, type, percent }).text
  const steps = (now: string, wanted: string): unknown => one({ of: 'hibernation', now, wanted }).steps

  it('writes the state down, or says that it cannot be remembered', () => {
    expect(text(false, 0, 0)).toBe('wyl')
    expect(text(true, 2, 0)).toBe('wl rodzaj=2 rozmiar=0')
    expect(text(true, 1, 0)).toBe('wl rodzaj=1 rozmiar=0')
    expect(text(true, 2, 60)).toBe('wl rodzaj=2 rozmiar=60')
    // An unknown kind or an unreadable size: there would be no way back, so hibernation may not be switched off.
    expect(text(true, 0, 0)).toBeNull()
    expect(text(true, 3, 0)).toBeNull()
    expect(text(true, 2, -1)).toBeNull()
  })

  it('switches off and on, and leaves alone what is already so', () => {
    expect(steps('wl rodzaj=2 rozmiar=0', 'wyl')).toEqual(['off'])
    expect(steps('wyl', 'wyl')).toEqual([])
    expect(steps('wyl', 'wl')).toEqual(['on'])
    expect(steps('wl rodzaj=1 rozmiar=0', 'wl')).toEqual([])
    expect(steps('wl rodzaj=2 rozmiar=60', 'wl rodzaj=2 rozmiar=60')).toEqual([])
  })

  it('without a word from Windows about the kind „on” is still on, and off is still off', () => {
    expect(steps('wl', 'wl')).toEqual([])
    expect(steps('wl', 'wyl')).toEqual(['off'])
    expect(steps('wl', 'wl rodzaj=1 rozmiar=0')).toEqual(['size 0', 'type reduced'])
    expect(steps('wl', 'wl rodzaj=2 rozmiar=40')).toEqual(['size 40'])
  })

  it('brings back the kind and the size of the file from any other one', () => {
    /** What powercfg makes of a file: a size of its own is always the full file, and the small one takes none. */
    const run = (state: string, step: string): string => {
      if (step === 'on') return 'wl rodzaj=2 rozmiar=0'
      if (step === 'off') return 'wyl'
      const [, type, percent] = /rodzaj=(\d) rozmiar=(\d+)/.exec(state)!
      if (step.startsWith('size ')) return `wl rodzaj=${step === 'size 0' ? type : 2} rozmiar=${step.slice(5)}`
      if (step === 'type reduced' && percent !== '0') throw new Error('powercfg: 0x57')
      return `wl rodzaj=${step === 'type reduced' ? 1 : 2} rozmiar=${percent}`
    }
    const states = ['wyl', 'wl rodzaj=1 rozmiar=0', 'wl rodzaj=2 rozmiar=0', 'wl rodzaj=2 rozmiar=40', 'wl rodzaj=2 rozmiar=60']
    for (const from of states)
      for (const to of states) {
        let now = from
        for (let i = 0; i < 3; i++) for (const step of steps(now, to) as string[]) now = run(now, step)
        expect(now, `${from} → ${to}`).toBe(to)
      }
    expect(steps('wl rodzaj=1 rozmiar=40', 'wl rodzaj=2 rozmiar=40')).toEqual(['size 40'])
  })
})
