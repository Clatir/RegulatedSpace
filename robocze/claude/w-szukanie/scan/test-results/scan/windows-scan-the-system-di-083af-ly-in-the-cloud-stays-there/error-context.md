# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan.spec.ts >> the system disk adds up with Windows, and a file kept only in the cloud stays there
- Location: tests\windows\scan.spec.ts:68:1

# Error details

```
Error: expect(received).toBeLessThanOrEqual(expected)

Expected: <= 0.001
Received:    0.0015225078399326703
```

# Test source

```ts
  1   | /**
  2   |  * The whole way of a scan on a real Windows: the installed service, the agent, the result as the window reads it. The disk
  3   |  * of the machine has to add up to 0,1 % (D10), the test disk byte by byte with the second scanner. Windows CI only.
  4   |  */
  5   | import { expect, test } from '@playwright/test'
  6   | import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
  7   | import { join, resolve } from 'node:path'
  8   | import { F } from '../../src/shared/scanFormat'
  9   | import { findPath } from '../../src/scan/tree'
  10  | import { ScanView } from '../../src/scan/view'
  11  | import { Agent, exe, PROGRAMS, ps, REAL, ROOT, run, stopService, type Line } from './tools'
  12  | 
  13  | const CLOUD = `${ROOT}\\chmura`
  14  | const OUT = `${ROOT}\\wyniki`
  15  | const DISKS = [
  16  |   { cluster: 4096, file: 'D:\\rs-4096.vhdx' },
  17  |   { cluster: 65536, file: 'D:\\rs-65536.vhdx' },
  18  |   { cluster: 512, file: 'D:\\rs-512.vhd' }
  19  | ]
  20  | const say = (text: string): void => {
  21  |   console.log(text)
  22  |   if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
  23  | }
  24  | const pwsh = (file: string, ...args: string[]): string => {
  25  |   const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows', file), ...args], {}, 900_000)
  26  |   if (r.code !== 0) throw new Error(`${file} ${args.join(' ')} (${r.code}):\n${r.out}`)
  27  |   return r.out
  28  | }
  29  | 
  30  | let agent: Agent
  31  | test.beforeAll(() => {
  32  |   rmSync(ROOT, { recursive: true, force: true })
  33  |   for (const d of [ROOT, OUT, PROGRAMS]) mkdirSync(d, { recursive: true })
  34  |   cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  35  |   const r = run(exe('helper', 'rs-setup'), ['install'])
  36  |   if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  37  |   agent = Agent.open('helper')
  38  | })
  39  | test.afterAll(async () => {
  40  |   await agent?.close()
  41  |   await stopService(REAL)
  42  |   run(exe('helper', 'rs-setup'), ['remove'])
  43  | })
  44  | 
  45  | /** The scan by the service: the finished event and the file as the window would open it. */
  46  | async function scan(letter: string, during?: (id: string) => void): Promise<{ view: ScanView; file: string; ms: number }> {
  47  |   const from = Date.now()
  48  |   const started = await agent.service('scan.start', { letter })
  49  |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  50  |   const id = started.scanId!
  51  |   during?.(id)
  52  |   const end = await agent.until((l: Line) => l.scanId === id && ['scan.done', 'scan.failed', 'scan.cancelled'].includes(String(l.type)), 9 * 60_000)
  53  |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  54  |   const file = String(end.file)
  55  |   return { view: new ScanView(id, readFileSync(file)), file, ms: Date.now() - from }
  56  | }
  57  | 
  58  | const report = (what: string, v: ScanView, ms: number): void => {
  59  |   const s = v.summary()
  60  |   const b = s.balance
  61  |   say(`${what}: ${s.files} plików, ${s.folders} folderów, ${ms} ms; Windows ${b.usedByWindows} B, pliki ${b.files} B, konta ${b.accounts} B, niewyjaśnione ${b.unexplained} B (${((100 * b.unexplained) / b.usedByWindows).toFixed(4)} %), pominięte ${v.s.header.skipped.length}`)
  62  |   for (const x of v.s.header.skipped.slice(0, 20)) say(`  pominięte: ${x.reason} ${x.path} ${x.detail}`)
  63  | }
  64  | 
  65  | /** The node of a path, or -1. */
  66  | const at = (v: ScanView, path: string): number => findPath(v.s, v.t, path)
  67  | 
  68  | test('the system disk adds up with Windows, and a file kept only in the cloud stays there', async () => {
  69  |   pwsh('chmura.ps1', '-Zbuduj', '-Folder', CLOUD)
  70  |   try {
  71  |     const file = `${CLOUD}\\tylko w chmurze.bin`
  72  |     const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${file}')`))
  73  |     const before = attributes()
  74  |     expect(before & 0x400000, 'plik nie jest pusty na dysku').toBeTruthy()
  75  |     const { view, ms } = await scan('C')
  76  |     report('C:', view, ms)
  77  |     const b = view.summary().balance
> 78  |     expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
      |                                                       ^ Error: expect(received).toBeLessThanOrEqual(expected)
  79  |     expect(view.s.header.skipped).toEqual([])
  80  |     expect(b.complete).toBe(true)
  81  |     const node = at(view, file)
  82  |     expect(node).toBeGreaterThan(0)
  83  |     expect(view.row(node)).toMatchObject({ alloc: 0, size: 100 * 1024 * 1024 })
  84  |     expect(view.s.flags[node]! & F.CLOUD).toBeTruthy()
  85  |     expect(attributes()).toBe(before)
  86  |     expect(agent.lines.filter((l) => l.type === 'scan.progress').length).toBeGreaterThan(3)
  87  |   } finally {
  88  |     pwsh('chmura.ps1', '-Sprzatnij', '-Folder', CLOUD)
  89  |   }
  90  | })
  91  | 
  92  | for (const { cluster, file } of DISKS) {
  93  |   test(`the test disk with clusters of ${cluster} B is the same for both scanners`, async () => {
  94  |     pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', String(cluster), '-Plik', file)
  95  |     try {
  96  |       const json = `${OUT}\\drugi-${cluster}.json`
  97  |       say(pwsh('dysk-testowy.ps1', '-Sprawdz', '-Zablokuj', '-Plik', file, '-Wynik', json).split(/\r?\n/).slice(-4).join('\n'))
  98  |       const { view, file: result, ms } = await scan('X')
  99  |       report(`X: ${cluster}`, view, ms)
  100 |       // Windows changes its reservation by itself, also between the two scanners; that ours is right shows in the balance.
  101 |       const second = JSON.parse(readFileSync(json, 'utf8')) as { konta: Record<string, { bajty: number | null }> }
  102 |       second.konta.reserved!.bajty = null
  103 |       writeFileSync(json, JSON.stringify(second))
  104 |       const same = run('python', [resolve('tests/ntfs/drugi/porownaj.py'), result, json])
  105 |       expect(same.code, same.out).toBe(0)
  106 |       say(same.out.trim())
  107 |       // Not „≤ 0,1 %”: nothing writes to this disk, so not a byte may be left.
  108 |       expect(view.summary().balance).toMatchObject({ unexplained: 0, complete: true })
  109 |     } finally {
  110 |       pwsh('dysk-testowy.ps1', '-Sprzatnij', '-Plik', file)
  111 |     }
  112 |   })
  113 | }
  114 | 
  115 | /** A scan through folders by the agent. */
  116 | async function walk(path: string, name: string): Promise<{ view: ScanView; ms: number }> {
  117 |   const out = `${OUT}\\${name}.rss`
  118 |   const from = Date.now()
  119 |   const started = await agent.ask('walk.start', { path, out, scanId: name })
  120 |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  121 |   // The result waits for the window's word: until then its file is empty.
  122 |   await agent.until((l) => l.scanId === started.scanId && (l.phase === 'waiting' || l.type === 'scan.failed'), 5 * 60_000)
  123 |   expect(statSync(out).size).toBe(0)
  124 |   expect(await agent.ask('walk.write', { scanId: name })).toMatchObject({ ok: true })
  125 |   const end = await agent.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), 5 * 60_000)
  126 |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done', file: out })
  127 |   return { view: new ScanView(name, readFileSync(out)), ms: Date.now() - from }
  128 | }
  129 | 
  130 | const FILES: [string, number][] = [['duży.bin', 3_000_000], ['a\\mały.txt', 10], ['a\\b\\pusty', 0], ['a\\b\\zażółć gęślą.bin', 70_000]]
  131 | const put = (root: string): void => {
  132 |   mkdirSync(`${root}a\\b`, { recursive: true })
  133 |   for (const [f, n] of FILES) writeFileSync(root + f, Buffer.alloc(n, 7))
  134 | }
  135 | const bytes = FILES.reduce((s, [, n]) => s + n, 0)
  136 | 
  137 | test('an internal disk with exFAT is scanned through its folders', async () => {
  138 |   const image = 'D:\\rs-exfat.vhdx'
  139 |   const diskpart = (lines: string[]): void => {
  140 |     writeFileSync(`${OUT}\\diskpart.txt`, lines.join('\r\n'))
  141 |     const r = run('diskpart.exe', ['/s', `${OUT}\\diskpart.txt`])
  142 |     if (r.code !== 0) throw new Error(r.out)
  143 |   }
  144 |   diskpart([`create vdisk file=${image} maximum=500 type=expandable`, `select vdisk file=${image}`, 'attach vdisk', 'create partition primary', 'format fs=exfat quick label=RSEXFAT', 'assign letter=Y'])
  145 |   try {
  146 |     put('Y:\\')
  147 |     const refused = await agent.service('scan.start', { letter: 'Y' })
  148 |     expect(refused).toMatchObject({ ok: false, code: 'odmowa' })
  149 |     const { view, ms } = await walk('Y:\\', 'exfat')
  150 |     report('Y: exFAT', view, ms)
  151 |     expect(view.s.header).toMatchObject({ source: 'walk', volume: { fs: 'exFAT', kind: 'internal', label: 'RSEXFAT' }, skipped: [] })
  152 |     expect(view.row(0).size).toBeGreaterThanOrEqual(bytes)
  153 |     const cluster = view.s.header.volume.clusterBytes
  154 |     for (const [f, n] of FILES) expect(view.row(at(view, `Y:\\${f}`)), f).toMatchObject({ size: n, alloc: Math.ceil(n / cluster) * cluster })
  155 |     // What is left is the disk's own lists of folders and its map: a few clusters.
  156 |     const b = view.summary().balance
  157 |     expect(b.unexplained).toBeGreaterThanOrEqual(0)
  158 |     expect(b.unexplained).toBeLessThan(16 * cluster)
  159 |   } finally {
  160 |     diskpart([`select vdisk file=${image}`, 'detach vdisk'])
  161 |     rmSync(image, { force: true })
  162 |   }
  163 | })
  164 | 
  165 | test('a network disk is scanned with the rights of the account', async () => {
  166 |   const folder = `${ROOT}\\udział`
  167 |   mkdirSync(folder)
  168 |   ps(`New-SmbShare -Name rs-test -Path '${folder}' -FullAccess (whoami) | Out-Null; net use N: \\\\localhost\\rs-test | Out-Null`)
  169 |   try {
  170 |     put('N:\\')
  171 |     const listed = await agent.ask('volumes')
  172 |     expect(listed.volumes).toEqual(expect.arrayContaining([expect.objectContaining({ letter: 'N', kind: 'network', method: 'walk' }), expect.objectContaining({ letter: 'C', kind: 'internal', system: true, method: 'mft' })]))
  173 |     const { view, ms } = await walk('N:\\', 'siec')
  174 |     report('N: sieć', view, ms)
  175 |     expect(view.summary()).toMatchObject({ files: FILES.length, folders: 2, balance: { complete: true }, volume: { kind: 'network' } })
  176 |     expect(view.row(0).size).toBe(bytes)
  177 |     for (const [f, n] of FILES) expect(view.row(at(view, `N:\\${f}`)).size, f).toBe(n)
  178 |     expect(existsSync(`N:\\${FILES[0]![0]}`)).toBe(true)
```