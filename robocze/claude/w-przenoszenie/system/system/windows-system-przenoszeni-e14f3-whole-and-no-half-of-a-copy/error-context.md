# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie.spec.ts >> trouble on the way leaves the original whole and no half of a copy
- Location: tests\windows\system-przenoszenie.spec.ts:230:1

# Error details

```
Error: pełny dysk: oryginał się zmienił:
jest: . | atr 30 | utw 130955616012603322 | zm 131474016067968775 | otw 134429552120835295 | prawa 00101400bf01130001010000000000050b000000,001b1400000001e001010000000000050b000000,00131400ff011f00010100000000000512000000,00131800ff011f0001020000000000052000000020020000,00131800a900120001020000000000052000000021020000, | rekord 562949954829722 | nazw 1 | zm.rekordu 134429552120303775 | usn 3617276736 | strumień :na wierzchu 3000 f377014a6fa98d4babd26cee
jest: \Długa | atr 10 | utw 130955616045999242 | zm 131474016025619449 | otw 134429552120855526 | prawa 00101400bf01130001010000000000050b000000,001b1400000001e001010000000000050b000000,00131400ff011f00010100000000000512000000,00131800ff011f0001020000000000052000000020020000,00131800a900120001020000000000052000000021020000, | rekord 281474978119392 | nazw 1 | zm.rekordu 134429552120303775 | usn 3617276440
jest: \Długa\0dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd | atr 10 | utw 130955616046200601 | zm 131474016073175753 | otw 134429552120855526 | prawa 00101400bf01130001010000000000050b000000,001b1400000001e001010000000000050b000000,00131400ff011f00010100000000000512000000,00131800ff011f0001020000000000052000000020020000,00131800a900120001020000000000052000000021020000, | rekord 281474978119393 | nazw 1 | zm.rekordu 134429552120303775 | usn 3617275904
jest: \Długa\0dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\1dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd | atr 10 | utw 130955616098275751 | zm 131474016045581595 | otw 134429552120855526 | prawa 00101400bf01130001010000000000050b000000,001b1400000001e001010000000000050b000000,00131400ff011f00010100000000000512000000,00131800ff011f0001020000000000052000000020020000,00131800a900120001020000000000052000000021020000, | rekord 281474978119395 | nazw 1 | zm.rekordu 134429552120303775 | usn 3617274592
jest: \Długa\0dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\1dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\2dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd | atr 10 | utw 130955616093762506 | zm 131474016035073742 | otw 134429552120855526 | prawa 00101400bf01130001010000000000050b000000,001b1400000001e001010000000000050b000000,00131400ff011f00010100000000000512000000,00131800ff011f0001020000000000052000000020020000,00131800a900120001020000000000052000000021020000, | rekord 281474978119397 | nazw 1 | zm.rekordu 134429552120303775 | usn 3617273664
jest: \Długa\0dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\1dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\2dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\3dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd | atr 10 | utw 130955616074046547 | zm 131474016080174287 | otw 134429552120855526 | prawa 00101400bf01130001010000000000050b000000,001b1400000001e001010000000000050b000000,00131400ff011f00010100000000000512000000,00131800ff011f0001020000000000052000000020020000,00131800a900120001020000000000052000000021020000, | rekord 281474978119399 | nazw 1 | zm.rekordu 134429552120303775 | usn 3617272736
jest: \Długa\0dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\1dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\2dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\3dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\4dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd | atr 10 | utw 130955616092596732 | zm 131474016069175854 | otw 134429552120867920 | prawa 00101400bf01130001010000000000050b000000,001b1400000001e001010000000000050b000000,00131400ff011f00010100000000000512000000,00131800ff011f0001020000000000052000000020020000,00131800a900120001020000000000052000000021020000, | rekord 281474978119401 | nazw 1 | zm.rekordu 134429552120303775 | usn 3617271808
jest: \Długa\0dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\1dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\2dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\3dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\4dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\5dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd | atr 10 | utw 130955616020070382 | zm 131474016030467134 | otw 134429552120867920 | prawa 00101400bf01130001010000000000050b000000,001b1400000001e001010000000000050b000000,00131400ff011f00010100000000000512000000,00131800ff011f0001020000000000052000000020020000,00131800a900
jest: \Długa\0dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\1dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\2dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\3dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\4dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\5dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\6dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd | atr 10 | utw 130955616077977890 | zm 131474016002435321 | otw 134429552
jest: \Długa\0dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\1dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\2dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\3dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\4dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\5dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\6dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd\7dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd
jest: \Pusty | atr 10 | utw 130955616028589091 | zm 131474016053927692 | otw 134429552120887986 | prawa 00101400bf01130001010000000000050b000000,001b1400000001e001010000000000050b000000,00131400ff011f00010100000000000512000000,00131800ff011f0001020000000000052000000020020000,00131800a900120001020000000000052000000021020000, | rekord 281474978119381 | nazw 1 | zm.rekordu 134429552120296059 | usn 3617267096
jest: \Pusty\W środku | atr 10 | utw 130955616003153807 | zm 131474016005793035 | otw 134429552120887986 | prawa 00101400bf01130001010000000000050b000000,001b1400000001e001010000000000050b000000,00131400ff011f00010100000000000512000000,00131800ff011f0001020000000000052000000020020000,00131800a900120001020000000000052000000021020000, | rekord 281474978119382 | nazw 1 | zm.rekordu 134429552120296059 | usn 3617266944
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
  35  |   const a = is.split('\n')
  36  |   const b = was.split('\n')
  37  |   const lines = [...a.filter((l) => !b.includes(l)).map((l) => `jest: ${l}`), ...b.filter((l) => !a.includes(l)).map((l) => `było: ${l}`)].slice(0, 12)
> 38  |   throw new Error(`${what}:\n${lines.map((l) => l.slice(0, 1500)).join('\n')}`)
      |         ^ Error: pełny dysk: oryginał się zmienił:
  39  | }
  40  | const diskpart = (...lines: string[]): void => {
  41  |   const file = `${ROOT}\\diskpart.txt`
  42  |   writeFileSync(file, lines.join('\r\n'))
  43  |   const r = run('diskpart.exe', ['/s', file])
  44  |   if (r.code !== 0) throw new Error(`diskpart: ${r.out}`)
  45  | }
  46  | const attach = (): void => {
  47  |   diskpart(`select vdisk file=${VHD}`, 'attach vdisk')
  48  |   for (let i = 0; i < 100 && !existsSync(DISK); i++) ps('Start-Sleep -Milliseconds 100')
  49  | }
  50  | const detach = (): void => diskpart(`select vdisk file=${VHD}`, 'detach vdisk')
  51  | const leftovers = (): string[] => readdirSync(DISK).filter((n) => n.startsWith('~RegulatedSpace'))
  52  | const ended = (l: Line): boolean => ['move.done', 'move.failed', 'move.cancelled'].includes(String(l.type))
  53  | 
  54  | test.beforeAll(() => {
  55  |   prepare()
  56  |   const csc = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', `/out:${PROBA}`, resolve('helper/tests/move-windows/Proba.cs')])
  57  |   if (csc.code !== 0) throw new Error(csc.out)
  58  |   // The disk should note every opening of a file, so that one left behind by reading would be seen.
  59  |   console.log(run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', '0']).out, run('fsutil.exe', ['behavior', 'query', 'disablelastaccess']).out)
  60  |   run('reg.exe', ['add', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\FileSystem', '/v', 'NtfsEnableDirCaseSensitivity', '/t', 'REG_DWORD', '/d', '1', '/f'])
  61  |   // A failed test starts this file anew.
  62  |   if (existsSync(VHD)) {
  63  |     if (!existsSync(DISK)) attach()
  64  |     return
  65  |   }
  66  |   mkdirSync(FROM, { recursive: true })
  67  |   diskpart(`create vdisk file=${VHD} maximum=1200 type=expandable`, `select vdisk file=${VHD}`, 'attach vdisk', 'create partition primary', 'format fs=ntfs quick label=RSCEL', `assign letter=${LETTER}`)
  68  | })
  69  | test.afterAll(() => {
  70  |   if (existsSync(DISK)) detach()
  71  | })
  72  | 
  73  | test('PRÓBA: prawa i drugie nazwy', () => {
  74  |   console.log(run(PROBA, ['experiment', `${DISK}próba`], {}, 60_000).out)
  75  |   console.log(ps(`(Get-Acl 'V:\\').Sddl; icacls 'V:\\próba' /T`))
  76  | })
  77  | 
  78  | let agent: Agent
  79  | /** The build with the limits of a test, after it has cleaned up. */
  80  | async function fresh(): Promise<Agent> {
  81  |   agent = Agent.open('helper-test')
  82  |   expect(await agent.ask('init')).toMatchObject({ ok: true })
  83  |   return agent
  84  | }
  85  | test.afterEach(async () => agent?.close())
  86  | 
  87  | interface Pause {
  88  |   at: 'checked' | 'copied' | 'compared' | 'ready' | 'named'
  89  |   then: () => void | Promise<void>
  90  | }
  91  | /** One move to its end, with something done in a pause. */
  92  | async function move(path: string, to: string, pause?: Pause): Promise<Line> {
  93  |   const before = agent.lines.length
  94  |   const started = await agent.ask('move.start', { path, to, test: { ...LIMITS, pause: pause?.at } })
  95  |   if (!started.ok) return started
  96  |   if (pause) {
  97  |     await agent.until((l) => agent.lines.indexOf(l) >= before && l.type === 'move.test' && l.moveId === started.moveId, 120_000)
  98  |     await pause.then()
  99  |     await agent.ask('move.test.go')
  100 |   }
  101 |   return agent.until((l) => l.moveId === started.moveId && ended(l), 300_000)
  102 | }
  103 | const tree = (name: string, megabytes: number): string => {
  104 |   const path = `${FROM}\\${name}`
  105 |   if (!existsSync(path)) {
  106 |     const made = proba('tree', path, String(megabytes))
  107 |     console.log(made)
  108 |     expect(made, 'maszyna odmówiła zbyt wielu przypadków').not.toMatch(/(BRAK[^]*){3}/)
  109 |   }
  110 |   return path
  111 | }
  112 | 
  113 | test('a copy has everything the original has, and the original is as it was', async () => {
  114 |   const path = tree('Wszystko', 64)
  115 |   const before = exact(path)
  116 |   const was = picture(path)
  117 |   await fresh()
  118 |   const from = Date.now()
  119 |   const end = await move(path, `${DISK}Wszystko`)
  120 |   console.log(`przeniesienie: ${Date.now() - from} ms`, JSON.stringify(end))
  121 |   expect(end).toMatchObject({ type: 'move.done', path, to: `${DISK}Wszystko`, shared: false })
  122 |   same(picture(`${DISK}Wszystko`), was, 'kopia różni się od oryginału')
  123 |   same(exact(path), before, 'oryginał się zmienił')
  124 |   expect(leftovers()).toEqual([])
  125 |   const record = BigInt(ps(`(fsutil file queryFileID '${path}') -replace '.*0x','0x' -replace '\\s',''`).trim())
  126 |   const done = end as unknown as MoveDone
  127 |   expect(BigInt(done.record) | (BigInt(done.seq) << 48n)).toBe(record & 0xffffffffffffffffn)
  128 |   const progress = agent.lines.filter((l) => l.type === 'move.progress')
  129 |   expect(new Set(progress.map((l) => l.phase))).toEqual(new Set(['check', 'copy', 'compare']))
  130 |   for (let i = 1; i < progress.length; i++) expect(Number(progress[i]!.done)).toBeGreaterThanOrEqual(Number(progress[i - 1]!.done))
  131 |   // move.json holds nothing once everything has ended.
  132 |   expect(statSync(`${process.env.LOCALAPPDATA}\\RegulatedSpace Test\\move.json`).size).toBe(0)
  133 | })
  134 | 
  135 | test('a single file moves too, to a folder and under a new name', async () => {
  136 |   const path = `${FROM}\\jeden plik.bin`
  137 |   proba('tree', `${FROM}\\Do pliku`, '8')
  138 |   renameSync(`${FROM}\\Do pliku\\ze strumieniem.txt`, path)
```