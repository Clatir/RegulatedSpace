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
    expect(nvme({})).toEqual({ health: 'dobry', celsius: 40, detail: 'Zużycie według producenta: 3%, zapas: 100%.' })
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
