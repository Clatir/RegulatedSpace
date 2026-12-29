# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> the program ended at any moment leaves the original whole, and the next start says what stayed and removes nothing
- Location: tests\windows\system-przenoszenie.spec.ts:518:1

# Error details

```
Error: próba 2, ziarno 4227, po 1327 ms (compare, nazwa docelowa): niecała kopia pod nazwą docelową (364):
.
    jest: prawa 00031800ff011f0001020000000000052000000020020000,00031400ff011f00010100000000000512000000,00001800ff011f0001020000000000052000000020020000,000b140000000010010100000000000300000000,00031800a900120001020000000000052000000021020000,000218000400000001020000000000052000000021020000,000218000200000001020000000000052000000021020000,
    było: prawa 
\CON
    jest: prawa 00001800ff011f0001020000000000052000000020020000,00001400ff011f00010100000000000512000000,00001800a900120001020000000000052000000021020000,
    było: prawa 
\Długa
    jest: prawa 00031800ff011f0001020000000000052000000020020000,00031400ff011f00010100000000000512000000,00001800ff011f0001020000000000052000000020020000,000b140000000010010100000000000300000000,00031800a900120001020000000000052000000021020000,000218000400000001020000000000052000000021020000,000218000200000001020000000000052000000021020000,
    było: prawa 
\Długa\0dddddddddddddddddddddddddddddddd…dddddddddddddddddddddddddddddddddddddddd
    jest: prawa 00031800ff011f0001020000000000052000000020020000,00031400ff011f00010100000000000512000000,00001800ff011f0001020000000000052000000020020000,000b140000000010010100000000000300000000,00031800a900120001020000000000052000000021020000,000218000400000001020000000000052000000021020000,000218000200000001020000000000052000000021020000,
    było: prawa 
\Długa\0dddddddddddddddddddddddddddddddd…dddddddddddddddddddddddddddddddddddddddd
    jest: prawa 00031800ff011f0001020000000000052000000020020000,00031400ff011f00010100000000000512000000,00001800ff011f0001020000000000052000000020020000,000b140000000010010100000000000300000000,00031800a900120001020000000000052000000021020000,000218000400000001020000000000052000000021020000,000218000200000001020000000000052000000021020000,
    było: prawa 
\Długa\0dddddddddddddddddddddddddddddddd…dddddddddddddddddddddddddddddddddddddddd
    jest: prawa 00031800ff011f0001020000000000052000000020020000,00031400ff011f00010100000000000512000000,00001800ff011f0001020000000000052000000020020000,000b140000000010010100000000000300000000,00031800a900120001020000000000052000000021020000,000218000400000001020000000000052000000021020000,000218000200000001020000000000052000000021020000,
    było: prawa 
\Długa\0dddddddddddddddddddddddddddddddd…dddddddddddddddddddddddddddddddddddddddd
    jest: prawa 00031800ff011f0001020000000000052000000020020000,00031400ff011f00010100000000000512000000,00001800ff011f0001020000000000052000000020020000,000b140000000010010100000000000300000000,00031800a900120001020000000000052000000021020000,000218000400000001020000000000052000000021020000,000218000200000001020000000000052000000021020000,
    było: prawa 
\Długa\0dddddddddddddddddddddddddddddddd…dddddddddddddddddddddddddddddddddddddddd
    jest: prawa 00031800ff011f0001020000000000052000000020020000,00031400ff011f00010100000000000512000000,00001800ff011f0001020000000000052000000020020000,000b140000000010010100000000000300000000,00031800a900120001020000000000052000000021020000,000218000400000001020000000000052000000021020000,000218000200000001020000000000052000000021020000,
    było: prawa 
\Długa\0dddddddddddddddddddddddddddddddd…dddddddddddddddddddddddddddddddddddddddd
    jest: prawa 00031800ff011f0001020000000000052000000020020000,00031400ff011f00010100000000000512000000,00001800ff011f0001020000000000052000000020020000,000b140000000010010100000000000300000000,00031800a900120001020000000000052000000021020000,000218000400000001020000000000052000000021020000,000218000200000001020000000000052000000021020000,
    było: prawa 
\Długa\0dddddddddddddddddddddddddddddddd…dddddddddddddddddddddddddddddddddddddddd
    jest: prawa 00031800ff011f0001020000000000052000000020020000,00031400ff011f00010100000000000512000000,00001800ff011f0001020000000000052000000020020000,000b140000000010010100000000000300000000,00031800a900120001020000000000052000000021020000,000218000400000001020000000000052000000021020000,000218000200000001020000000000052000000021020000,
    było: prawa 
\Długa\0dddddddddddddddddddddddddddddddd…dddddddddddddddddddddddddddddddddddddddd
    jest: prawa 00031800ff011f0001020000000000052000000020020000,00031400ff011f00010100000000000512000000,00001800ff011f0001020000000000052000000020020000,000b140000000010010100000000000300000000,00031800a900120001020000000000052000000021020000,000218000400000001020000000000052000000021020000,000218000200000001020000000000052000000021020000,
    było: prawa 
\Długa\0dddddddddddddddddddddddddddddddd…ddddddddddddddddddddddddddddddd\plik.bin
    jest: prawa 00001800ff011f0001020000000000052000000020020000,00001400ff011f00010100000000000512000000,00001800a900120001020000000000052000000021020000,
    było: prawa 
```

# Test source

```ts
  1   | /**
  2   |  * move.start and cloud.free on a real Windows: what the copy keeps, and that the original is whole whatever happens. The
  3   |  * trees are made and described by a program of the test (helper/tests/move-windows), not by the code under test. The new
  4   |  * disk is a virtual one. Windows CI only.
  5   |  */
  6   | import { expect, test } from '@playwright/test'
  7   | import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
  8   | import { join, resolve } from 'node:path'
  9   | import type { CloudFreed, MoveDone } from '../../src/shared/files'
  10  | import { Agent, agentAs, makeAccount, prepare, ps, PROGRAMS, ROOT, run, SHARED, sleep, type Line } from './tools'
  11  | 
  12  | const FROM = `${ROOT}\\przenoszenie`
  13  | const VHD = `${ROOT}\\dysk-docelowy.vhdx`
  14  | const LETTER = 'V'
  15  | const DISK = `${LETTER}:\\`
  16  | const PROBA = join(PROGRAMS, 'proba.exe')
  17  | const LIMITS = { from: FROM, to: DISK }
  18  | const TEMPORARY = /^~RegulatedSpace [0-9a-f]{32}\.tmp$/
  19  | 
  20  | const proba = (...args: string[]): string => {
  21  |   const r = run(PROBA, args, {}, 300_000)
  22  |   if (r.code !== 0) throw new Error(`proba ${args.join(' ')}: ${r.out}`)
  23  |   return r.out
  24  | }
  25  | /** Everything about the original, also what a copy cannot have. */
  26  | const exact = (path: string): string => proba('picture', path, 'exact')
  27  | /** Nobody may keep the date of the last opening of a file that may only be read. */
  28  | const picture = (path: string): string =>
  29  |   proba('picture', path)
  30  |     .split('\n')
  31  |     .map((l) => (l.startsWith('\\Tylko odczyt') ? l.replace(/ \| otw \d+/, '') : l))
  32  |     .join('\n')
  33  | const same = (is: string, was: string, what: string): void => {
  34  |   if (is === was) return
  35  |   const fields = (text: string): Map<string, string[]> => new Map(text.trim().split('\n').map((l) => l.split(' | ')).map((f) => [f[0]!, f.slice(1)]))
  36  |   const a = fields(is)
  37  |   const b = fields(was)
  38  |   const lines: string[] = []
  39  |   for (const path of new Set([...a.keys(), ...b.keys()])) {
  40  |     const [now, before] = [a.get(path), b.get(path)]
  41  |     const differs = (x: string[] | undefined, y: string[] | undefined): string => (x ? x.filter((f) => !y?.includes(f)).join(' | ').slice(0, 400) : 'nie ma')
  42  |     const [is, was] = [differs(now, before), differs(before, now)]
  43  |     if (is || was) lines.push(`${path.length > 90 ? `${path.slice(0, 40)}…${path.slice(-40)}` : path}\n    jest: ${is}\n    było: ${was}`)
  44  |   }
> 45  |   throw new Error(`${what} (${lines.length}):\n${lines.slice(0, 12).join('\n')}`)
      |         ^ Error: próba 2, ziarno 4227, po 1327 ms (compare, nazwa docelowa): niecała kopia pod nazwą docelową (364):
  46  | }
  47  | /**
  48  |  * Everything of the original as before. In the folder where the account may not write attributes Windows notes the opening and
  49  |  * lets nobody take it back; reading leaves that one date behind there, and nowhere else.
  50  |  */
  51  | const untouched = (path: string, before: string, what: string): void => {
  52  |   const known = (text: string): string => text.replace(/^(\\Tylko odczyt.*?) \| otw \d+/gm, '$1')
  53  |   same(known(exact(path)), known(before), what)
  54  | }
  55  | const diskpart = (...lines: string[]): void => {
  56  |   const file = `${ROOT}\\diskpart.txt`
  57  |   writeFileSync(file, lines.join('\r\n'))
  58  |   const r = run('diskpart.exe', ['/s', file])
  59  |   if (r.code !== 0) throw new Error(`diskpart: ${r.out}`)
  60  | }
  61  | const attach = (): void => {
  62  |   diskpart(`select vdisk file=${VHD}`, 'attach vdisk')
  63  |   for (let i = 0; i < 100 && !existsSync(DISK); i++) ps('Start-Sleep -Milliseconds 100')
  64  | }
  65  | const detach = (): void => diskpart(`select vdisk file=${VHD}`, 'detach vdisk')
  66  | const leftovers = (): string[] => readdirSync(DISK).filter((n) => n.startsWith('~RegulatedSpace'))
  67  | /** What the program knows it left behind; asking removes nothing. */
  68  | const left = async (): Promise<string[]> => {
  69  |   const r = await agent.ask('move.left')
  70  |   expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  71  |   return (r.items as { id: string; path: string }[]).map((i) => i.path)
  72  | }
  73  | const ended = (l: Line): boolean => ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type))
  74  | 
  75  | test.beforeAll(() => {
  76  |   prepare()
  77  |   const csc = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', `/out:${PROBA}`, resolve('helper/tests/move-windows/Proba.cs')])
  78  |   if (csc.code !== 0) throw new Error(csc.out)
  79  |   // The disk should note every opening of a file, so that one left behind by reading would be seen.
  80  |   console.log(run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', '0']).out, run('fsutil.exe', ['behavior', 'query', 'disablelastaccess']).out)
  81  |   run('reg.exe', ['add', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem', '/v', 'NtfsEnableDirCaseSensitivity', '/t', 'REG_DWORD', '/d', '1', '/f'])
  82  |   // A failed test starts this file anew.
  83  |   if (existsSync(VHD)) {
  84  |     if (!existsSync(DISK)) attach()
  85  |     return
  86  |   }
  87  |   mkdirSync(FROM, { recursive: true })
  88  |   diskpart(`create vdisk file=${VHD} maximum=1200 type=expandable`, `select vdisk file=${VHD}`, 'attach vdisk', 'create partition primary', 'format fs=ntfs quick label=RSCEL', `assign letter=${LETTER}`)
  89  | })
  90  | test.afterAll(() => {
  91  |   if (existsSync(DISK)) detach()
  92  | })
  93  | 
  94  | let agent: Agent
  95  | /** The build with the limits of a test. */
  96  | async function fresh(): Promise<Agent> {
  97  |   agent = Agent.open('helper-test')
  98  |   expect(await agent.ask('init')).toMatchObject({ ok: true })
  99  |   return agent
  100 | }
  101 | test.afterEach(async () => agent?.close())
  102 | 
  103 | interface Pause {
  104 |   at: 'checked' | 'copied' | 'compared' | 'ready' | 'named'
  105 |   then: () => void | Promise<void>
  106 | }
  107 | /** One move to its end, with something done in a pause. */
  108 | async function move(path: string, to: string, pause?: Pause): Promise<Line> {
  109 |   const before = agent.lines.length
  110 |   const started = await agent.ask('move.start', { path, to, test: { ...LIMITS, pause: pause?.at } })
  111 |   if (!started.ok) return started
  112 |   if (pause) {
  113 |     await agent.until((l) => agent.lines.indexOf(l) >= before && l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  114 |     await pause.then()
  115 |     await agent.ask('move.test.go')
  116 |   }
  117 |   return agent.until((l) => l.moveId === started.moveId && ended(l), 300_000)
  118 | }
  119 | /** A copy is as true as to have the folder nobody may write to or delete from. */
  120 | const wipe = (copy: string): void => {
  121 |   const closed = `${copy}\\Tylko odczyt`
  122 |   if (existsSync(closed)) ps(`icacls '${closed}' /reset /T /Q | Out-Null`)
  123 |   rmSync(copy, { recursive: true, force: true })
  124 | }
  125 | const tree = (name: string, megabytes: number): string => {
  126 |   const path = `${FROM}\\${name}`
  127 |   if (!existsSync(path)) {
  128 |     const made = proba('tree', path, String(megabytes))
  129 |     console.log(made)
  130 |     expect(made, 'maszyna odmówiła zbyt wielu przypadków').not.toMatch(/(BRAK[^]*){3}/)
  131 |   }
  132 |   return path
  133 | }
  134 | 
  135 | test('on a freshly formatted disk the copy has its own rights and those every new file there gets', async () => {
  136 |   // Such a disk does not mark what a file took over from its folder, and Windows then does not add it to a given list.
  137 |   const path = `${FROM}\\prawa`
  138 |   mkdirSync(path, { recursive: true })
  139 |   for (const n of ['zwykły.txt', 'własne.txt']) writeFileSync(`${path}\\${n}`, 'x')
  140 |   ps(`icacls '${path}\\własne.txt' /grant '*S-1-5-32-546:R' | Out-Null`)
  141 |   mkdirSync(`${DISK}wzór`)
  142 |   writeFileSync(`${DISK}wzór\\plik.txt`, 'x')
  143 |   await fresh()
  144 |   expect(await move(path, `${DISK}prawa`)).toMatchObject({ type: 'move.done' })
  145 |   const places = [DISK, `${DISK}prawa`, `${DISK}wzór`, `${DISK}prawa\\zwykły.txt`, `${DISK}wzór\\plik.txt`, `${DISK}prawa\\własne.txt`]
```