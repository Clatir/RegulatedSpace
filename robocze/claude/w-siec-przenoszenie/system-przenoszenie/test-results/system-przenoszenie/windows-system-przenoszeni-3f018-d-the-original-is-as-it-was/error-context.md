# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-przenoszenie-siec.spec.ts >> network: to a server, from it and between two the copy is the same, and the original is as it was
- Location: tests\windows\system-przenoszenie-siec.spec.ts:201:1

# Error details

```
Error: z dysku sieciowego: kopia różni się od oryginału (5):
.
    jest: otw 131214816015831450| strumień :na wierzchu 3000 f377014a6fa98d4babd26cee
    było: otw 134429970048311374| strumień :na wierzchu 3000 f377014a6fa98d4babd26cee
\Długa\0dddddddddddddddddddddddddddddddd…dddddddddddddddddddddddddddddddddddddddd
    jest: otw 131214816027066960
    było: otw 134429970035409534
\Długa\0dddddddddddddddddddddddddddddddd…dddddddddddddddddddddddddddddddddddddddd
    jest: otw 131214816084120672
    było: otw 134429970035369234
\Skompresowany
    jest: otw 131214816001551976
    było: otw 134429970035580882
\Wiele małych
    jest: otw 131214816016675779
    było: otw 134429970045519656
```

# Test source

```ts
  1   | /**
  2   |  * move.check, move.start and move.left with a network disk on one side or on both, on a real Windows that serves its own
  3   |  * folders to itself. What came of it is looked at from behind the server, on the disk it serves, and not through the network
  4   |  * and the code under test. Windows CI only.
  5   |  */
  6   | import { expect, test } from '@playwright/test'
  7   | import { execFile } from 'node:child_process'
  8   | import { closeSync, existsSync, linkSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
  9   | import { connect, createServer, type Socket } from 'node:net'
  10  | import { join, resolve } from 'node:path'
  11  | import type { MoveDone } from '../../src/shared/files'
  12  | import { Agent, prepare, ps, PROGRAMS, ROOT, run, sleep, type Line } from './tools'
  13  | 
  14  | const BASE = `${ROOT}\\przenoszenie-siec`
  15  | /** Things of this computer, and the folder behind the share N:, both on the disk with Windows. */
  16  | const HERE = `${BASE}\\dysk`
  17  | const NEAR = `${BASE}\\serwer`
  18  | /** Another disk: the folder behind the share O:, and a place that is not shared. */
  19  | const DISK = 'V:\\'
  20  | const FAR = `${DISK}serwer`
  21  | const LOCAL = `${DISK}lokalne`
  22  | const VHD = `${ROOT}\\dysk-siec.vhdx`
  23  | const PROBA = join(PROGRAMS, 'proba.exe')
  24  | const PORT = 10445
  25  | const TEMPORARY = /^~RegulatedSpace [0-9a-f]{32}\.tmp$/
  26  | const PLACE = 'Oryginał leży tam, gdzie leżał.'
  27  | 
  28  | // ------------------------------------------------------------------ what a tree is
  29  | 
  30  | const proba = (...args: string[]): string => {
  31  |   const r = run(PROBA, args, {}, 300_000)
  32  |   if (r.code !== 0) throw new Error(`proba ${args.join(' ')}: ${r.out}`)
  33  |   return r.out
  34  | }
  35  | const exact = (path: string): string => proba('picture', path, 'exact')
  36  | /** The folder nobody may write to keeps the date of the last opening for itself. */
  37  | const closed = (text: string): string => text.replace(/^(\\Tylko odczyt.*?) \| otw \d+/gm, '$1')
  38  | /** Without what a server decides for itself: rights, and on a server also how its disk packs things. */
  39  | const picture = (path: string, server: boolean): string =>
  40  |   closed(proba('picture', path))
  41  |     .replace(/ \| prawa [^|\n]*/g, '')
  42  |     .replace(/ \| atr ([0-9a-f]+)/g, (_, a: string) => ` | atr ${(parseInt(a, 16) & (server ? ~0x800 : ~0)).toString(16)}`)
  43  |     .replace(server ? / skompresowany/g : /$^/g, '')
  44  | const same = (is: string, was: string, what: string): void => {
  45  |   if (is === was) return
  46  |   const fields = (text: string): Map<string, string[]> => new Map(text.trim().split('\n').map((l) => l.split(' | ').map((f) => f.trim())).map((f) => [f[0]!, f.slice(1)]))
  47  |   const [a, b] = [fields(is), fields(was)]
  48  |   const lines: string[] = []
  49  |   for (const path of new Set([...a.keys(), ...b.keys()])) {
  50  |     const [now, before] = [a.get(path), b.get(path)]
  51  |     const differs = (x?: string[], y?: string[]): string => (x ? x.filter((f) => !y?.includes(f)).join(' | ').slice(0, 400) : 'nie ma')
  52  |     if (differs(now, before) || differs(before, now)) lines.push(`${path.length > 90 ? `${path.slice(0, 40)}…${path.slice(-40)}` : path}\n    jest: ${differs(now, before)}\n    było: ${differs(before, now)}`)
  53  |   }
> 54  |   throw new Error(`${what} (${lines.length}):\n${lines.slice(0, 12).join('\n')}`)
      |         ^ Error: z dysku sieciowego: kopia różni się od oryginału (5):
  55  | }
  56  | const untouched = (path: string, before: string, what: string): void => same(closed(exact(path)), closed(before), `${what}: oryginał się zmienił`)
  57  | const tree = (path: string, megabytes: number): string => {
  58  |   if (!existsSync(path)) {
  59  |     const made = proba('tree', path, String(megabytes), 'siec')
  60  |     console.log(made)
  61  |     expect(made, 'maszyna odmówiła zbyt wielu przypadków').not.toMatch(/(BRAK[^]*){3}/)
  62  |   }
  63  |   return path
  64  | }
  65  | 
  66  | // ------------------------------------------------------------------ servers and disks
  67  | 
  68  | const share = (name: string, path: string): void => void ps(`if (-not (Get-SmbShare '${name}' -ErrorAction SilentlyContinue)) { New-SmbShare -Name '${name}' -Path '${path}' -FullAccess (whoami) | Out-Null }`)
  69  | const unshare = (name: string): void => void ps(`Remove-SmbShare '${name}' -Force`)
  70  | /** Not with `spawnSync`: the way through this test (Between) has to keep working meanwhile. */
  71  | const use = (...args: string[]): Promise<void> => new Promise((ok, no) => execFile('net.exe', ['use', ...args], (e, out, err) => (e ? no(new Error(`net use ${args.join(' ')}: ${out}${err}`)) : ok())))
  72  | const letter = async (name: string, address: string, ...more: string[]): Promise<void> => {
  73  |   if (!ps(`(Get-SmbMapping -LocalPath '${name}' -ErrorAction SilentlyContinue).RemotePath`)) await use(name, address, ...more)
  74  | }
  75  | const diskpart = (...lines: string[]): void => {
  76  |   const file = `${ROOT}\\diskpart-siec.txt`
  77  |   writeFileSync(file, lines.join('\r\n'))
  78  |   const r = run('diskpart.exe', ['/s', file])
  79  |   if (r.code !== 0) throw new Error(`diskpart: ${r.out}`)
  80  | }
  81  | const disk = (file: string, fs: string, at: string): void => {
  82  |   if (existsSync(`${at}:\\`)) return
  83  |   if (existsSync(file)) diskpart(`select vdisk file=${file}`, 'attach vdisk')
  84  |   else diskpart(`create vdisk file=${file} maximum=1500 type=expandable`, `select vdisk file=${file}`, 'attach vdisk', 'create partition primary', `format fs=${fs} quick label=RSSIEC`, `assign letter=${at}`)
  85  | }
  86  | 
  87  | /** A cable between the program and the server of this machine that can be cut or go quiet. */
  88  | class Between {
  89  |   private readonly all = new Set<Socket>()
  90  |   private quiet = false
  91  |   private readonly server = createServer((a) => {
  92  |     const b = connect({ host: '127.0.0.1', port: 445 })
  93  |     for (const [from, to] of [[a, b], [b, a]] as const) {
  94  |       this.all.add(from)
  95  |       from.setNoDelay()
  96  |       from.on('data', (d) => void to.write(d))
  97  |       from.on('error', () => undefined)
  98  |       from.on('close', () => {
  99  |         this.all.delete(from)
  100 |         to.destroy()
  101 |       })
  102 |       if (this.quiet) from.pause()
  103 |     }
  104 |   })
  105 |   open(): Promise<void> {
  106 |     return new Promise((ok) => this.server.listen(PORT, ok))
  107 |   }
  108 |   freeze(): void {
  109 |     this.quiet = true
  110 |     for (const s of this.all) s.pause()
  111 |   }
  112 |   thaw(): void {
  113 |     this.quiet = false
  114 |     for (const s of this.all) s.resume()
  115 |   }
  116 |   close(): void {
  117 |     this.server.close()
  118 |     for (const s of this.all) s.destroy()
  119 |   }
  120 | }
  121 | 
  122 | test.beforeAll(async () => {
  123 |   prepare()
  124 |   if (!existsSync(PROBA)) {
  125 |     const csc = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', `/out:${PROBA}`, resolve('helper/tests/move-windows/Proba.cs')])
  126 |     if (csc.code !== 0) throw new Error(csc.out)
  127 |   }
  128 |   console.log(run('fsutil.exe', ['behavior', 'set', 'disablelastaccess', '0']).out)
  129 |   disk(VHD, 'ntfs', DISK[0]!)
  130 |   for (const d of [HERE, NEAR, FAR, LOCAL]) mkdirSync(d, { recursive: true })
  131 |   share('rs-near', NEAR)
  132 |   share('rs-far', FAR)
  133 |   await letter('N:', '\\\\localhost\\rs-near')
  134 |   await letter('O:', '\\\\localhost\\rs-far')
  135 | })
  136 | 
  137 | // ------------------------------------------------------------------ the agent
  138 | 
  139 | let agent: Agent
  140 | async function fresh(): Promise<Agent> {
  141 |   agent = Agent.open('helper-test')
  142 |   expect(await agent.ask('init')).toMatchObject({ ok: true })
  143 |   return agent
  144 | }
  145 | /** What one test left must not decide about the next; each of them looks for leftovers of its own. */
  146 | test.beforeEach(() => {
  147 |   for (const d of [FAR, LOCAL, NEAR]) for (const n of leftovers(d)) wipe(`${d}\\${n}`)
  148 | })
  149 | test.afterEach(async () => {
  150 |   const slow = agent?.lines.filter((l) => l.type === 'log') ?? []
  151 |   if (slow.length) console.log(slow.map((l) => String(l.message).slice(0, 600)).join('\n'))
  152 |   await agent?.close()
  153 | })
  154 | 
```