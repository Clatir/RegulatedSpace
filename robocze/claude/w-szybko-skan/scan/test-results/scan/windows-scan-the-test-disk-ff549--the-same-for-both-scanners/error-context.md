# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan.spec.ts >> the test disk with clusters of 65536 B is the same for both scanners
- Location: tests\windows\scan.spec.ts:121:3

# Error details

```
Error: dysk-testowy.ps1 -Sprawdz -Zablokuj -Plik D:\rs-65536.vhdx -Wynik C:\rs-test\wyniki\drugi-65536.json (1):
Total free bytes                : 1�155�727�360 (  1,1 GB)
Total bytes                     : 1�571�684�352 (  1,5 GB)
Total quota free bytes          : 1�155�727�360 (  1,1 GB)
Unavailable pool bytes          :             0 (  0,0 KB)
Quota unavailable pool bytes    :             0 (  0,0 KB)
Used bytes                      :   411�238�400 (392,2 MB)
Total Reserved bytes            :     4�718�592 (  4,5 MB)
Volume storage reserved bytes   :             0 (  0,0 KB)
Available committed bytes       :             0 (  0,0 KB)
Pool available bytes            :             0 (  0,0 KB)

Exception: D:\a\RegulatedSpace\RegulatedSpace\tests\windows\dysk-testowy.ps1:29
Line |
  29 |  . DE -ne 0) { throw "$program $($argumenty -join ' '): kod $LASTEXITCOD .
     |                ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
     | python D:\a\RegulatedSpace\RegulatedSpace\tests\windows\..\ntfs\drugi\drugi_skaner.py \\.\X: --pliki --wynik
     | C:\rs-test\wyniki\drugi-65536.json --zablokuj --wolne 1155727360: kod 2, Nie da się przeskanować \\.\X::
     | [WinError 5] Access is denied.

```

# Test source

```ts
  1   | /**
  2   |  * The whole way of a scan on a real Windows: the installed service, the agent, the result as the window reads it. The disk
  3   |  * of the machine has to add up to 0,1 % (D10), the test disk byte by byte with the second scanner. Windows CI only.
  4   |  */
  5   | import { expect, test } from '@playwright/test'
  6   | import { appendFileSync, copyFileSync, cpSync, existsSync, linkSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs'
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
> 26  |   if (r.code !== 0) throw new Error(`${file} ${args.join(' ')} (${r.code}):\n${r.out}`)
      |                           ^ Error: dysk-testowy.ps1 -Sprawdz -Zablokuj -Plik D:\rs-65536.vhdx -Wynik C:\rs-test\wyniki\drugi-65536.json (1):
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
  45  | interface Done { view: ScanView; file: string; ms: number; second: number | null; log: string[] }
  46  | 
  47  | /** The bar of a phase never goes back, and one with an end reaches it. */
  48  | function wrongBar(lines: readonly Line[]): string[] {
  49  |   const last = new Map<string, { done: number; total: number }>()
  50  |   const wrong: string[] = []
  51  |   for (const l of lines) {
  52  |     const now = { done: Number(l.done), total: Number(l.total) }
  53  |     const before = last.get(String(l.phase))
  54  |     if (!now.total) continue
  55  |     if (before && now.done < before.done) wrong.push(`${l.phase}: z ${before.done} do ${now.done}`)
  56  |     last.set(String(l.phase), now)
  57  |   }
  58  |   for (const [phase, { done, total }] of last) if (done < total) wrong.push(`${phase}: koniec na ${done} z ${total}`)
  59  |   return wrong
  60  | }
  61  | 
  62  | /** The scan by the service: the finished event, the file as the window would open it and what the service wrote about it. */
  63  | async function scan(letter: string, during?: (id: string) => void): Promise<Done> {
  64  |   const from = Date.now()
  65  |   const started = await agent.service('scan.start', { letter })
  66  |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  67  |   const id = started.scanId!
  68  |   // When each phase began: looking for changes after the names is the second reading, with the waiting before it.
  69  |   const steps: { phase: unknown; at: number }[] = []
  70  |   const watch = setInterval(() => {
  71  |     const phase = agent.lines.findLast((l) => l.scanId === id && l.type === 'scan.progress')?.phase
  72  |     if (phase !== undefined && phase !== steps.at(-1)?.phase) steps.push({ phase, at: Date.now() })
  73  |   }, 20)
  74  |   during?.(id)
  75  |   const end = await agent.until((l: Line) => l.scanId === id && ['scan.done', 'scan.failed', 'scan.cancelled'].includes(String(l.type)), 9 * 60_000)
  76  |   clearInterval(watch)
  77  |   const again = steps.findIndex((x, i) => x.phase === 'changes' && steps[i - 1]?.phase === 'names')
  78  |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  79  |   expect(wrongBar(agent.lines.filter((l) => l.scanId === id && l.type === 'scan.progress')), 'pasek postępu').toEqual([])
  80  |   const file = String(end.file)
  81  |   // Every line begins with its time.
  82  |   const log = readFileSync(`${REAL.data}\\log\\service.log`, 'utf8').split(/\r?\n/).filter((l) => l.includes(' skan: ') && l >= new Date(from).toISOString())
  83  |   return { view: new ScanView(id, readFileSync(file)), file, log, ms: Date.now() - from, second: again < 0 ? null : (steps.slice(again).find((x) => x.phase === 'write')?.at ?? Date.now()) - steps[again]!.at }
  84  | }
  85  | 
  86  | const report = (what: string, v: ScanView, ms: number): void => {
  87  |   const s = v.summary()
  88  |   const b = s.balance
  89  |   say(`${what}: ${s.files} plików, ${s.folders} folderów, ${ms} ms; Windows ${b.usedByWindows} B (w trakcie ${b.changedDuring} B, mapa zajętości ${v.s.header.bitmapUsed} B), pliki ${b.files} B, konta ${b.accounts} B, niewyjaśnione ${b.unexplained} B (${((100 * b.unexplained) / b.usedByWindows).toFixed(4)} %), pominięte ${v.s.header.skipped.length}`)
  90  |   for (const x of v.s.header.skipped.slice(0, 20)) say(`  pominięte: ${x.reason} ${x.path} ${x.detail}`)
  91  | }
  92  | 
  93  | /** The node of a path, or -1. */
  94  | const at = (v: ScanView, path: string): number => findPath(v.s, v.t, path)
  95  | 
  96  | test('the system disk adds up with Windows, and a file kept only in the cloud stays there', async () => {
  97  |   pwsh('chmura.ps1', '-Zbuduj', '-Folder', CLOUD)
  98  |   try {
  99  |     const file = `${CLOUD}\\tylko w chmurze.bin`
  100 |     const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${file}')`))
  101 |     const before = attributes()
  102 |     expect(before & 0x400000, 'plik nie jest pusty na dysku').toBeTruthy()
  103 |     const { view, ms } = await scan('C')
  104 |     report('C:', view, ms)
  105 |     const b = view.summary().balance
  106 |     expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  107 |     expect(view.s.header.skipped).toEqual([])
  108 |     expect(b.complete).toBe(true)
  109 |     const node = at(view, file)
  110 |     expect(node).toBeGreaterThan(0)
  111 |     expect(view.row(node)).toMatchObject({ alloc: 0, size: 100 * 1024 * 1024 })
  112 |     expect(view.s.flags[node]! & F.CLOUD).toBeTruthy()
  113 |     expect(attributes()).toBe(before)
  114 |     expect(agent.lines.filter((l) => l.type === 'scan.progress').length).toBeGreaterThan(3)
  115 |   } finally {
  116 |     pwsh('chmura.ps1', '-Sprzatnij', '-Folder', CLOUD)
  117 |   }
  118 | })
  119 | 
  120 | for (const { cluster, file } of DISKS) {
  121 |   test(`the test disk with clusters of ${cluster} B is the same for both scanners`, async () => {
  122 |     pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', String(cluster), '-Plik', file)
  123 |     try {
  124 |       const json = `${OUT}\\drugi-${cluster}.json`
  125 |       say(pwsh('dysk-testowy.ps1', '-Sprawdz', '-Zablokuj', '-Plik', file, '-Wynik', json).split(/\r?\n/).slice(-4).join('\n'))
  126 |       const { view, file: result, ms } = await scan('X')
```