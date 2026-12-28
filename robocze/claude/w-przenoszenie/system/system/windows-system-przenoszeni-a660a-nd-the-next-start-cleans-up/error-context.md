# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> the program ended at any moment leaves the original whole, and the next start cleans up
- Location: tests\windows\system-przenoszenie.spec.ts:347:1

# Error details

```
Error: próba 0, ziarno 609014, po 1809 ms (compare, nazwa docelowa): oryginał się zmienił (4):
\Tylko odczyt
    jest: otw 134429562100862486
    było: otw 134429562047477140
\Tylko odczyt\głębiej
    jest: otw 134429562100862486
    było: otw 134429562047477140
\Tylko odczyt\głębiej\plik.txt
    jest: otw 134429562095493430
    było: otw 131214816074064114
\Tylko odczyt\w środku.txt
    jest: otw 134429562095493430
    było: otw 131214816034404002
```

# Test source

```ts
  1   | /**
  2   |  * move.start and cloud.free on a real Windows: what the copy keeps, and that the original is whole whatever happens. The
  3   |  * trees are made and described by a program of the test (helper/tests/move-windows), not by the code under test. The new
  4   |  * disk is a virtual one. Windows CI only.
  5   |  */
  6   | import { expect, test } from '@playwright/test'
  7   | import { closeSync, existsSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs'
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
      |         ^ Error: próba 0, ziarno 609014, po 1809 ms (compare, nazwa docelowa): oryginał się zmienił (4):
  46  | }
  47  | const diskpart = (...lines: string[]): void => {
  48  |   const file = `${ROOT}\\diskpart.txt`
  49  |   writeFileSync(file, lines.join('\r\n'))
  50  |   const r = run('diskpart.exe', ['/s', file])
  51  |   if (r.code !== 0) throw new Error(`diskpart: ${r.out}`)
  52  | }
  53  | const attach = (): void => {
  54  |   diskpart(`select vdisk file=${VHD}`, 'attach vdisk')
  55  |   for (let i = 0; i < 100 && !existsSync(DISK); i++) ps('Start-Sleep -Milliseconds 100')
  56  | }
  57  | const detach = (): void => diskpart(`select vdisk file=${VHD}`, 'detach vdisk')
  58  | const leftovers = (): string[] => readdirSync(DISK).filter((n) => n.startsWith('~RegulatedSpace'))
  59  | const ended = (l: Line): boolean => ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type))
  60  | 
  61  | test.beforeAll(() => {
  62  |   prepare()
  63  |   const csc = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', `/out:${PROBA}`, resolve('helper/tests/move-windows/Proba.cs')])
  64  |   if (csc.code !== 0) throw new Error(csc.out)
  65  |   // The disk should note every opening of a file, so that one left behind by reading would be seen.
  66  |   console.log(run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', '0']).out, run('fsutil.exe', ['behavior', 'query', 'disablelastaccess']).out)
  67  |   run('reg.exe', ['add', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem', '/v', 'NtfsEnableDirCaseSensitivity', '/t', 'REG_DWORD', '/d', '1', '/f'])
  68  |   // A failed test starts this file anew.
  69  |   if (existsSync(VHD)) {
  70  |     if (!existsSync(DISK)) attach()
  71  |     return
  72  |   }
  73  |   mkdirSync(FROM, { recursive: true })
  74  |   diskpart(`create vdisk file=${VHD} maximum=1200 type=expandable`, `select vdisk file=${VHD}`, 'attach vdisk', 'create partition primary', 'format fs=ntfs quick label=RSCEL', `assign letter=${LETTER}`)
  75  | })
  76  | test.afterAll(() => {
  77  |   if (existsSync(DISK)) detach()
  78  | })
  79  | 
  80  | let agent: Agent
  81  | /** The build with the limits of a test, after it has cleaned up. */
  82  | async function fresh(): Promise<Agent> {
  83  |   agent = Agent.open('helper-test')
  84  |   expect(await agent.ask('init')).toMatchObject({ ok: true })
  85  |   return agent
  86  | }
  87  | test.afterEach(async () => agent?.close())
  88  | 
  89  | interface Pause {
  90  |   at: 'checked' | 'copied' | 'compared' | 'ready' | 'named'
  91  |   then: () => void | Promise<void>
  92  | }
  93  | /** One move to its end, with something done in a pause. */
  94  | async function move(path: string, to: string, pause?: Pause): Promise<Line> {
  95  |   const before = agent.lines.length
  96  |   const started = await agent.ask('move.start', { path, to, test: { ...LIMITS, pause: pause?.at } })
  97  |   if (!started.ok) return started
  98  |   if (pause) {
  99  |     await agent.until((l) => agent.lines.indexOf(l) >= before && l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  100 |     await pause.then()
  101 |     await agent.ask('move.test.go')
  102 |   }
  103 |   return agent.until((l) => l.moveId === started.moveId && ended(l), 300_000)
  104 | }
  105 | /** A copy is as true as to have the folder nobody may write to or delete from. */
  106 | const wipe = (copy: string): void => {
  107 |   const closed = `${copy}\\Tylko odczyt`
  108 |   if (existsSync(closed)) ps(`icacls '${closed}' /reset /T /Q | Out-Null`)
  109 |   rmSync(copy, { recursive: true, force: true })
  110 | }
  111 | const tree = (name: string, megabytes: number): string => {
  112 |   const path = `${FROM}\\${name}`
  113 |   if (!existsSync(path)) {
  114 |     const made = proba('tree', path, String(megabytes))
  115 |     console.log(made)
  116 |     expect(made, 'maszyna odmówiła zbyt wielu przypadków').not.toMatch(/(BRAK[^]*){3}/)
  117 |   }
  118 |   return path
  119 | }
  120 | 
  121 | test('on a freshly formatted disk the copy has its own rights and those every new file there gets', async () => {
  122 |   // Such a disk does not mark what a file took over from its folder, and Windows then does not add it to a given list.
  123 |   const path = `${FROM}\\prawa`
  124 |   mkdirSync(path, { recursive: true })
  125 |   for (const n of ['zwykły.txt', 'własne.txt']) writeFileSync(`${path}\\${n}`, 'x')
  126 |   ps(`icacls '${path}\\własne.txt' /grant '*S-1-5-32-546:R' | Out-Null`)
  127 |   mkdirSync(`${DISK}wzór`)
  128 |   writeFileSync(`${DISK}wzór\\plik.txt`, 'x')
  129 |   await fresh()
  130 |   expect(await move(path, `${DISK}prawa`)).toMatchObject({ type: 'move.done' })
  131 |   const rights = (p: string): string => ps(`(Get-Acl -LiteralPath '${p}').GetSecurityDescriptorSddlForm('Access')`)
  132 |   console.log(rights(DISK), rights(`${DISK}prawa`), rights(`${DISK}prawa\\własne.txt`))
  133 |   expect(rights(`${DISK}prawa`)).toBe(rights(`${DISK}wzór`))
  134 |   expect(rights(`${DISK}prawa\\zwykły.txt`)).toBe(rights(`${DISK}wzór\\plik.txt`))
  135 |   const entries = (p: string): string[] => rights(p).match(/\([^)]*\)/g)!.map((e) => e.replace(/^\(A;ID;/, '(A;;'))
  136 |   expect(entries(`${DISK}prawa\\własne.txt`)).toEqual(['(A;;FR;;;BG)', ...entries(`${DISK}wzór\\plik.txt`)])
  137 |   // From now on the disk marks them, as one whose rights somebody has once set in Windows.
  138 |   ps(`icacls '${DISK}' /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null`)
  139 |   console.log(rights(DISK))
  140 | })
  141 | 
  142 | test('a copy has everything the original has, and the original is as it was', async () => {
  143 |   const path = tree('Wszystko', 64)
  144 |   const before = exact(path)
  145 |   const was = picture(path)
```