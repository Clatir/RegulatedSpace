# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\scan.spec.ts >> the test disk with clusters of 512 B is the same for both scanners
- Location: tests\windows\scan.spec.ts:148:3

# Error details

```
Error: dysk-testowy.ps1 -Sprawdz -Zablokuj -Plik D:\rs-512.vhd -Wynik C:\rs-test\wyniki\drugi-512.json (1):
Total free bytes                : 1�229�957�632 (  1,1 GB)
Total bytes                     : 1�571�749�376 (  1,5 GB)
Total quota free bytes          : 1�229�957�632 (  1,1 GB)
Unavailable pool bytes          :             0 (  0,0 KB)
Quota unavailable pool bytes    :             0 (  0,0 KB)
Used bytes                      :   222�724�608 (212,4 MB)
Total Reserved bytes            :   119�067�136 (113,6 MB)
Volume storage reserved bytes   :             0 (  0,0 KB)
Available committed bytes       :             0 (  0,0 KB)
Pool available bytes            :             0 (  0,0 KB)

Exception: D:\a\RegulatedSpace\RegulatedSpace\tests\windows\dysk-testowy.ps1:29
Line |
  29 |  . DE -ne 0) { throw "$program $($argumenty -join ' '): kod $LASTEXITCOD .
     |                ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
     | python D:\a\RegulatedSpace\RegulatedSpace\tests\windows\..\ntfs\drugi\drugi_skaner.py \\.\X: --pliki --wynik
     | C:\rs-test\wyniki\drugi-512.json --zablokuj --wolne 1229957632: kod 2, Nie da się przeskanować \\.\X::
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
  8   | import { CATALOG } from '../../src/shared/catalog'
  9   | import type { Places } from '../../src/shared/catalog/types'
  10  | import { F } from '../../src/shared/scanFormat'
  11  | import { findCategory } from '../../src/scan/catalog'
  12  | import { findPath } from '../../src/scan/tree'
  13  | import { ScanView } from '../../src/scan/view'
  14  | import { Agent, exe, PROGRAMS, ps, REAL, ROOT, run, stopService, type Line } from './tools'
  15  | 
  16  | const CLOUD = `${ROOT}\\chmura`
  17  | const OUT = `${ROOT}\\wyniki`
  18  | const DISKS = [
  19  |   { cluster: 4096, file: 'D:\\rs-4096.vhdx' },
  20  |   { cluster: 65536, file: 'D:\\rs-65536.vhdx' },
  21  |   { cluster: 512, file: 'D:\\rs-512.vhd' }
  22  | ]
  23  | const say = (text: string): void => {
  24  |   console.log(text)
  25  |   if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
  26  | }
  27  | const pwsh = (file: string, ...args: string[]): string => {
  28  |   const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows', file), ...args], {}, 900_000)
> 29  |   if (r.code !== 0) throw new Error(`${file} ${args.join(' ')} (${r.code}):\n${r.out}`)
      |                           ^ Error: dysk-testowy.ps1 -Sprawdz -Zablokuj -Plik D:\rs-512.vhd -Wynik C:\rs-test\wyniki\drugi-512.json (1):
  30  |   return r.out
  31  | }
  32  | 
  33  | let agent: Agent
  34  | test.beforeAll(() => {
  35  |   rmSync(ROOT, { recursive: true, force: true })
  36  |   for (const d of [ROOT, OUT, PROGRAMS]) mkdirSync(d, { recursive: true })
  37  |   cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  38  |   const r = run(exe('helper', 'rs-setup'), ['install'])
  39  |   if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  40  |   agent = Agent.open('helper')
  41  | })
  42  | test.afterAll(async () => {
  43  |   await agent?.close()
  44  |   await stopService(REAL)
  45  |   run(exe('helper', 'rs-setup'), ['remove'])
  46  | })
  47  | 
  48  | interface Done { view: ScanView; file: string; ms: number; second: number | null; log: string[] }
  49  | 
  50  | /** The bar of a phase never goes back, and one with an end reaches it. */
  51  | function wrongBar(lines: readonly Line[]): string[] {
  52  |   const last = new Map<string, { done: number; total: number }>()
  53  |   const wrong: string[] = []
  54  |   for (const l of lines) {
  55  |     const now = { done: Number(l.done), total: Number(l.total) }
  56  |     const before = last.get(String(l.phase))
  57  |     if (!now.total) continue
  58  |     if (before && now.done < before.done) wrong.push(`${l.phase}: z ${before.done} do ${now.done}`)
  59  |     last.set(String(l.phase), now)
  60  |   }
  61  |   for (const [phase, { done, total }] of last) if (done < total) wrong.push(`${phase}: koniec na ${done} z ${total}`)
  62  |   return wrong
  63  | }
  64  | 
  65  | /** The scan by the service: the finished event, the file as the window would open it and what the service wrote about it. */
  66  | async function scan(letter: string, during?: (id: string) => void): Promise<Done> {
  67  |   const from = Date.now()
  68  |   const started = await agent.service('scan.start', { letter })
  69  |   expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  70  |   const id = started.scanId!
  71  |   // When each phase began: looking for changes after the names is the second reading, with the waiting before it.
  72  |   const steps: { phase: unknown; at: number }[] = []
  73  |   const watch = setInterval(() => {
  74  |     const phase = agent.lines.findLast((l) => l.scanId === id && l.type === 'scan.progress')?.phase
  75  |     if (phase !== undefined && phase !== steps.at(-1)?.phase) steps.push({ phase, at: Date.now() })
  76  |   }, 20)
  77  |   during?.(id)
  78  |   const end = await agent.until((l: Line) => l.scanId === id && ['scan.done', 'scan.failed', 'scan.cancelled'].includes(String(l.type)), 9 * 60_000)
  79  |   clearInterval(watch)
  80  |   const again = steps.findIndex((x, i) => x.phase === 'changes' && steps[i - 1]?.phase === 'names')
  81  |   expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  82  |   expect(wrongBar(agent.lines.filter((l) => l.scanId === id && l.type === 'scan.progress')), 'pasek postępu').toEqual([])
  83  |   const file = String(end.file)
  84  |   // Every line begins with its time.
  85  |   const log = readFileSync(`${REAL.data}\\log\\service.log`, 'utf8').split(/\r?\n/).filter((l) => l.includes(' skan: ') && l >= new Date(from).toISOString())
  86  |   return { view: new ScanView(id, readFileSync(file)), file, log, ms: Date.now() - from, second: again < 0 ? null : (steps.slice(again).find((x) => x.phase === 'write')?.at ?? Date.now()) - steps[again]!.at }
  87  | }
  88  | 
  89  | const report = (what: string, v: ScanView, ms: number): void => {
  90  |   const s = v.summary()
  91  |   const b = s.balance
  92  |   say(`${what}: ${s.files} plików, ${s.folders} folderów, ${ms} ms; Windows ${b.usedByWindows} B (w trakcie ${b.changedDuring} B, mapa zajętości ${v.s.header.bitmapUsed} B), pliki ${b.files} B, konta ${b.accounts} B, niewyjaśnione ${b.unexplained} B (${((100 * b.unexplained) / b.usedByWindows).toFixed(4)} %), pominięte ${v.s.header.skipped.length}`)
  93  |   for (const x of v.s.header.skipped.slice(0, 20)) say(`  pominięte: ${x.reason} ${x.path} ${x.detail}`)
  94  | }
  95  | 
  96  | /** The node of a path, or -1. */
  97  | const at = (v: ScanView, path: string): number => findPath(v.s, v.t, path)
  98  | 
  99  | test('the system disk adds up with Windows, and a file kept only in the cloud stays there', async () => {
  100 |   pwsh('chmura.ps1', '-Zbuduj', '-Folder', CLOUD)
  101 |   const extra = `${ROOT}\\z atrybutem`
  102 |   mkdirSync(extra)
  103 |   writeFileSync(`${extra}\\program.exe`, 'x'.repeat(5000))
  104 |   for (const path of [extra, `${extra}\\program.exe`]) pwsh('atrybut-rozszerzony.ps1', '-Sciezka', path)
  105 |   // Downloaded long ago, one of them run since: „Czyszczenie” offers both.
  106 |   const old = ['uruchomiony.exe', 'zwykly.exe'].map((n) => `${extra}\\Downloads\\${n}`)
  107 |   mkdirSync(`${extra}\\Downloads`)
  108 |   for (const path of old) writeFileSync(path, 'x'.repeat(5000))
  109 |   pwsh('atrybut-rozszerzony.ps1', '-Sciezka', old[0]!)
  110 |   ps(old.map((path) => `$f = Get-Item '${path}'; $f.CreationTime = $f.LastWriteTime = $f.LastAccessTime = [datetime]'2024-01-02'`).join('; '))
  111 |   try {
  112 |     const file = `${CLOUD}\\tylko w chmurze.bin`
  113 |     const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${file}')`))
  114 |     const before = attributes()
  115 |     expect(before & 0x400000, 'plik nie jest pusty na dysku').toBeTruthy()
  116 |     const { view, ms } = await scan('C')
  117 |     report('C:', view, ms)
  118 |     const b = view.summary().balance
  119 |     expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  120 |     expect(view.s.header.skipped).toEqual([])
  121 |     expect(b.complete).toBe(true)
  122 |     const node = at(view, file)
  123 |     expect(node).toBeGreaterThan(0)
  124 |     expect(view.row(node)).toMatchObject({ alloc: 0, size: 100 * 1024 * 1024 })
  125 |     expect(view.s.flags[node]! & F.CLOUD).toBeTruthy()
  126 |     expect(view.s.flags[node]! & F.RECALL).toBeTruthy()
  127 |     expect(attributes()).toBe(before)
  128 |     // Windows gives an extended attribute to every program it has checked; that is no cloud.
  129 |     for (const path of [extra, `${extra}\\program.exe`]) {
```