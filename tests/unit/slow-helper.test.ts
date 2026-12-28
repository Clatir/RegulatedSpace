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
  const guard = (service: string | null, program: string | null, publisher: string | null): unknown => one({ of: 'guard', service, program, publisher }).guard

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
