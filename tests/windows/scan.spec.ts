/**
 * The whole way of a scan on a real Windows: the installed service, the agent, the result as the window reads it. The disk
 * of the machine has to add up to 0,1 % (D10), the test disk byte by byte with the second scanner. Windows CI only.
 */
import { expect, test } from '@playwright/test'
import { appendFileSync, copyFileSync, cpSync, existsSync, linkSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CATALOG } from '../../src/shared/catalog'
import type { Places } from '../../src/shared/catalog/types'
import { F } from '../../src/shared/scanFormat'
import { findCategory } from '../../src/scan/catalog'
import { findPath } from '../../src/scan/tree'
import { ScanView } from '../../src/scan/view'
import { Agent, exe, PROGRAMS, ps, REAL, ROOT, run, stopService, type Line } from './tools'

const CLOUD = `${ROOT}\\chmura`
const OUT = `${ROOT}\\wyniki`
const DISKS = [
  { cluster: 4096, file: 'D:\\rs-4096.vhdx' },
  { cluster: 65536, file: 'D:\\rs-65536.vhdx' },
  { cluster: 512, file: 'D:\\rs-512.vhd' }
]
const say = (text: string): void => {
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
}
const pwsh = (file: string, ...args: string[]): string => {
  const r = run('pwsh.exe', ['-NoProfile', '-NonInteractive', '-File', resolve('tests/windows', file), ...args], {}, 900_000)
  if (r.code !== 0) throw new Error(`${file} ${args.join(' ')} (${r.code}):\n${r.out}`)
  return r.out
}

let agent: Agent
test.beforeAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  for (const d of [ROOT, OUT, PROGRAMS]) mkdirSync(d, { recursive: true })
  cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  const r = run(exe('helper', 'rs-setup'), ['install'])
  if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  agent = Agent.open('helper')
})
test.afterAll(async () => {
  await agent?.close()
  await stopService(REAL)
  run(exe('helper', 'rs-setup'), ['remove'])
})

interface Done { view: ScanView; file: string; ms: number; second: number | null; log: string[] }

/** The bar of a phase never goes back, and one with an end reaches it. */
function wrongBar(lines: readonly Line[]): string[] {
  const last = new Map<string, { done: number; total: number }>()
  const wrong: string[] = []
  for (const l of lines) {
    const now = { done: Number(l.done), total: Number(l.total) }
    const before = last.get(String(l.phase))
    if (!now.total) continue
    if (before && now.done < before.done) wrong.push(`${l.phase}: z ${before.done} do ${now.done}`)
    last.set(String(l.phase), now)
  }
  for (const [phase, { done, total }] of last) if (done < total) wrong.push(`${phase}: koniec na ${done} z ${total}`)
  return wrong
}

/** The scan by the service: the finished event, the file as the window would open it and what the service wrote about it. */
async function scan(letter: string, during?: (id: string) => void): Promise<Done> {
  const from = Date.now()
  const started = await agent.service('scan.start', { letter })
  expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  const id = started.scanId!
  // When each phase began: looking for changes after the names is the second reading, with the waiting before it.
  const steps: { phase: unknown; at: number }[] = []
  const watch = setInterval(() => {
    const phase = agent.lines.findLast((l) => l.scanId === id && l.type === 'scan.progress')?.phase
    if (phase !== undefined && phase !== steps.at(-1)?.phase) steps.push({ phase, at: Date.now() })
  }, 20)
  during?.(id)
  const end = await agent.until((l: Line) => l.scanId === id && ['scan.done', 'scan.failed', 'scan.cancelled'].includes(String(l.type)), 9 * 60_000)
  clearInterval(watch)
  const again = steps.findIndex((x, i) => x.phase === 'changes' && steps[i - 1]?.phase === 'names')
  expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
  expect(wrongBar(agent.lines.filter((l) => l.scanId === id && l.type === 'scan.progress')), 'pasek postępu').toEqual([])
  const file = String(end.file)
  // Every line begins with its time.
  const log = readFileSync(`${REAL.data}\\log\\service.log`, 'utf8').split(/\r?\n/).filter((l) => l.includes(' skan: ') && l >= new Date(from).toISOString())
  return { view: new ScanView(id, readFileSync(file)), file, log, ms: Date.now() - from, second: again < 0 ? null : (steps.slice(again).find((x) => x.phase === 'write')?.at ?? Date.now()) - steps[again]!.at }
}

const report = (what: string, v: ScanView, ms: number): void => {
  const s = v.summary()
  const b = s.balance
  say(`${what}: ${s.files} plików, ${s.folders} folderów, ${ms} ms; Windows ${b.usedByWindows} B (w trakcie ${b.changedDuring} B, mapa zajętości ${v.s.header.bitmapUsed} B), pliki ${b.files} B, konta ${b.accounts} B, niewyjaśnione ${b.unexplained} B (${((100 * b.unexplained) / b.usedByWindows).toFixed(4)} %), pominięte ${v.s.header.skipped.length}`)
  for (const x of v.s.header.skipped.slice(0, 20)) say(`  pominięte: ${x.reason} ${x.path} ${x.detail}`)
}

/** The node of a path, or -1. */
const at = (v: ScanView, path: string): number => findPath(v.s, v.t, path)

test('the system disk adds up with Windows, and a file kept only in the cloud stays there', async () => {
  pwsh('chmura.ps1', '-Zbuduj', '-Folder', CLOUD)
  const extra = `${ROOT}\\z atrybutem`
  mkdirSync(extra)
  writeFileSync(`${extra}\\program.exe`, 'x'.repeat(5000))
  for (const path of [extra, `${extra}\\program.exe`]) pwsh('atrybut-rozszerzony.ps1', '-Sciezka', path)
  // Downloaded long ago, one of them run since: „Czyszczenie” offers both.
  const old = ['uruchomiony.exe', 'zwykly.exe'].map((n) => `${extra}\\Downloads\\${n}`)
  mkdirSync(`${extra}\\Downloads`)
  for (const path of old) writeFileSync(path, 'x'.repeat(5000))
  pwsh('atrybut-rozszerzony.ps1', '-Sciezka', old[0]!)
  ps(old.map((path) => `$f = Get-Item '${path}'; $f.CreationTime = $f.LastWriteTime = $f.LastAccessTime = [datetime]'2024-01-02'`).join('; '))
  try {
    const file = `${CLOUD}\\tylko w chmurze.bin`
    const attributes = (): number => Number(ps(`[int][IO.File]::GetAttributes('${file}')`))
    const before = attributes()
    expect(before & 0x400000, 'plik nie jest pusty na dysku').toBeTruthy()
    const { view, ms } = await scan('C')
    report('C:', view, ms)
    const b = view.summary().balance
    expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
    expect(view.s.header.skipped).toEqual([])
    expect(b.complete).toBe(true)
    const node = at(view, file)
    expect(node).toBeGreaterThan(0)
    expect(view.row(node)).toMatchObject({ alloc: 0, size: 100 * 1024 * 1024 })
    expect(view.s.flags[node]! & F.CLOUD).toBeTruthy()
    expect(view.s.flags[node]! & F.RECALL).toBeTruthy()
    expect(attributes()).toBe(before)
    // Windows gives an extended attribute to every program it has checked; that is no cloud.
    for (const path of [extra, `${extra}\\program.exe`]) {
      expect(at(view, path), path).toBeGreaterThan(0)
      expect(view.s.flags[at(view, path)]! & (F.CLOUD | F.RECALL), path).toBe(0)
    }
    const downloads = CATALOG.find((c) => c.id === 'downloads')!
    const offered = (profile: string, places = downloads.places) => findCategory(view, { ...downloads, places }, { USERPROFILE: profile, WINDIR: 'C:\\Windows', sid: null } as Places, Date.now())
    const found = offered(extra)
    say(`Pobrane: wiek liczony od: ${found.date}, otwarcie ${old.map((path) => view.row(at(view, path)).atime).join(' i ')}, za nowe ${found.tooNew}, pominięte ${JSON.stringify(found.left)}`)
    expect(found.items.map((i) => i.path).sort()).toEqual(old)
    expect(found.left).toEqual([])
    expect(offered(CLOUD, ['%USERPROFILE%\\*'])).toMatchObject({ items: [], left: [{ path: file, why: 'chmura' }] })
    expect(agent.lines.filter((l) => l.type === 'scan.progress').length).toBeGreaterThan(3)
  } finally {
    pwsh('chmura.ps1', '-Sprzatnij', '-Folder', CLOUD)
    rmSync(extra, { recursive: true, force: true })
  }
})

for (const { cluster, file } of DISKS) {
  test(`the test disk with clusters of ${cluster} B is the same for both scanners`, async () => {
    pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', String(cluster), '-Plik', file)
    try {
      const json = `${OUT}\\drugi-${cluster}.json`
      /** What the second scanner sees now. */
      const second = (): string => {
        say(pwsh('dysk-testowy.ps1', '-Sprawdz', '-Zablokuj', '-Plik', file, '-Wynik', json).split(/\r?\n/).slice(-4).join('\n'))
        // Windows changes its reservation by itself, also between the two scanners; that ours is right shows in the balance.
        const seen = JSON.parse(readFileSync(json, 'utf8')) as { konta: Record<string, { bajty: number | null }> }
        seen.konta.reserved!.bajty = null
        writeFileSync(json, JSON.stringify(seen))
        return JSON.stringify(seen)
      }
      let view: ScanView
      let same: ReturnType<typeof run>
      for (let i = 1; ; i++) {
        const before = second()
        // Tymczasowe: to, co robi Windows, zrobione na pewno.
        if (i === 1 && cluster === 4096) mkdirSync('X:\\zmiana')
        const ours = await scan('X')
        view = ours.view
        report(`X: ${cluster}`, view, ours.ms)
        same = run('python', [resolve('tests/ntfs/drugi/porownaj.py'), ours.file, json])
        // Windows makes folders of its own on a disk it has just been given. Only when the second scanner sees such a change itself
        // is there a reason to compare once more; a difference that is ours stays in every round.
        if (same.code === 0 || i === 3 || second() === before) break
        say(`dysk zmienił się między skanerami, porównanie jeszcze raz:\n${same.out.trim()}`)
      }
      expect(same.code, same.out).toBe(0)
      say(same.out.trim())
      // Not „≤ 0,1 %”: nothing writes to this disk, so not a byte may be left.
      expect(view.summary().balance).toMatchObject({ unexplained: 0, complete: true })
    } finally {
      pwsh('dysk-testowy.ps1', '-Sprzatnij', '-Plik', file)
    }
  })
}

test('what was deleted just before the scan is not counted: Windows writes its table down with a delay', async () => {
  const image = DISKS[0]!.file
  pwsh('dysk-testowy.ps1', '-Zbuduj', '-Klaster', '4096', '-Plik', image)
  try {
    // Three times, because the writing down can fall on any moment.
    for (let i = 1; i <= 3; i++) {
      mkdirSync('X:\\do usunięcia')
      writeFileSync('X:\\do usunięcia\\duży.bin', Buffer.alloc(200 * 1024 * 1024, i))
      for (let k = 0; k < 2000; k++) writeFileSync(`X:\\do usunięcia\\${k}.bin`, Buffer.alloc(20_000, i))
      await new Promise((r) => setTimeout(r, 10_000))
      rmSync('X:\\do usunięcia', { recursive: true })
      const { view, ms, log } = await scan('X')
      report(`X: zaraz po usunięciu (${i})`, view, ms)
      say(log.map((l) => `  ${l}`).join('\n'))
      expect.soft(at(view, 'X:\\do usunięcia')).toBe(-1)
      expect.soft(view.summary().balance).toMatchObject({ unexplained: 0, complete: true })
    }
  } finally {
    pwsh('dysk-testowy.ps1', '-Sprzatnij', '-Plik', image)
  }
})

/** Does the work when the scan of C: has read most of the table: its records then show what is no longer true. */
async function scanWhile(what: string, work: () => void): Promise<Done> {
  let done = false
  const result = await scan('C', (id) => {
    const wait = agent.until((l: Line) => l.scanId === id && l.phase === 'mft' && Number(l.done) > Number(l.total) * 0.9, 5 * 60_000)
    void wait.then(() => {
      work()
      done = true
    })
  })
  expect(done).toBe(true)
  report(`C: ${what}`, result.view, result.ms)
  say([`  drugi odczyt: ${result.second === null ? 'nie' : `${result.second} ms`}`, ...result.log].join('\n  '))
  // Reading the disk alone may give the right sum by luck, so the answer of Windows has to be seen: once before the table is
  // read, to know that there is a journal, and at least once after that.
  expect(result.log.filter((l) => l.includes('drugi odczyt pyta Windowsa')).length > 1).toBe(result.second !== null)
  expect(result.log.filter((l) => l.includes('Windows nie podał'))).toEqual([])
  return result
}
const addsUp = (view: ScanView): void => {
  const b = view.summary().balance
  expect(view.s.header.skipped).toEqual([])
  expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
  expect(b.complete).toBe(true)
}
/** Takes its place on the disk at once, without the writing. */
const big = (file: string): void => {
  writeFileSync(file, '')
  truncateSync(file, 512 * 1024 * 1024)
}

test('a big file deleted while the disk is read does not spoil the sum: the disk is read once more', async () => {
  const file = `${ROOT}\\znika w trakcie.bin`
  // The result has to be right every time. When Windows happens to write the change down at once, the first reading is right by
  // itself and there is no second one, so the disk is given a few chances to be behind.
  for (let left = 5, seen = false; !seen; left--) {
    expect(left, 'za każdym razem wystarczył pierwszy odczyt').toBeGreaterThan(0)
    ps(`$b = New-Object byte[] (64MB); (New-Object Random 1).NextBytes($b); $s = [IO.File]::Create('${file}'); for ($i = 0; $i -lt 8; $i++) { $s.Write($b, 0, $b.Length) }; $s.Flush($true); $s.Close()`)
    await new Promise((r) => setTimeout(r, 10_000))
    const { view, second } = await scanWhile('plik 512 MB usunięty w trakcie', () => rmSync(file))
    expect(at(view, file)).toBe(-1)
    addsUp(view)
    seen = second !== null
  }
})

test('a big file made while the disk is read is in the result', async () => {
  const file = `${ROOT}\\powstaje w trakcie.bin`
  try {
    const { view } = await scanWhile('plik 512 MB utworzony w trakcie', () => big(file))
    expect(view.row(at(view, file))).toMatchObject({ alloc: 512 * 1024 * 1024, size: 512 * 1024 * 1024 })
    addsUp(view)
  } finally {
    rmSync(file, { force: true })
  }
})

test('a file and a full folder moved while the disk is read are where they are now', async () => {
  const [from, to] = [`${ROOT}\\skąd`, `${ROOT}\\dokąd`]
  mkdirSync(`${from}\\folder\\głębiej`, { recursive: true })
  mkdirSync(to)
  try {
    for (const f of ['znika.bin', 'plik.bin', 'folder\\głębiej\\plik.bin']) big(`${from}\\${f}`)
    await new Promise((r) => setTimeout(r, 10_000))
    const { view } = await scanWhile('plik i folder przeniesione, inny plik usunięty', () => {
      renameSync(`${from}\\plik.bin`, `${to}\\plik.bin`)
      renameSync(`${from}\\folder`, `${to}\\inna nazwa`)
      // Moving alone does not change the sum, and only a sum that is off makes the scan look again.
      rmSync(`${from}\\znika.bin`)
    })
    expect(view.row(at(view, from))).toMatchObject({ files: 0 })
    expect(at(view, `${from}\\folder`)).toBe(-1)
    for (const f of ['plik.bin', 'inna nazwa\\głębiej\\plik.bin']) expect(view.row(at(view, `${to}\\${f}`)), f).toMatchObject({ alloc: 512 * 1024 * 1024 })
    addsUp(view)
  } finally {
    for (const f of [from, to]) rmSync(f, { recursive: true, force: true })
  }
})

/** A scan through folders by the agent. */
async function walk(path: string, name: string): Promise<{ view: ScanView; ms: number }> {
  const out = `${OUT}\\${name}.rss`
  const from = Date.now()
  const started = await agent.ask('walk.start', { path, out, scanId: name })
  expect(started, JSON.stringify(started)).toMatchObject({ ok: true })
  // The result waits for the window's word: until then its file is empty.
  await agent.until((l) => l.scanId === started.scanId && (l.phase === 'waiting' || l.type === 'scan.failed'), 5 * 60_000)
  expect(statSync(out).size).toBe(0)
  expect(await agent.ask('walk.write', { scanId: name })).toMatchObject({ ok: true })
  const end = await agent.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), 5 * 60_000)
  expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done', file: out })
  return { view: new ScanView(name, readFileSync(out)), ms: Date.now() - from }
}

const FILES: [string, number][] = [['duży.bin', 3_000_000], ['a\\mały.txt', 10], ['a\\b\\pusty', 0], ['a\\b\\zażółć gęślą.bin', 70_000]]
const put = (root: string): void => {
  mkdirSync(`${root}a\\b`, { recursive: true })
  for (const [f, n] of FILES) writeFileSync(root + f, Buffer.alloc(n, 7))
}
const bytes = FILES.reduce((s, [, n]) => s + n, 0)

/** A disk of its own as Y:, with another file system; it takes only the place that is used. */
async function onDisk(fs: string, megabytes: number, work: () => Promise<void>): Promise<void> {
  const image = `D:\\rs-${fs}.vhdx`
  const diskpart = (lines: string[]): void => {
    writeFileSync(`${OUT}\\diskpart.txt`, lines.join('\r\n'))
    const r = run('diskpart.exe', ['/s', `${OUT}\\diskpart.txt`])
    if (r.code !== 0) throw new Error(r.out)
  }
  diskpart([`create vdisk file=${image} maximum=${megabytes} type=expandable`, `select vdisk file=${image}`, 'attach vdisk', 'create partition primary', `format fs=${fs} quick label=RS${fs.toUpperCase()}`, 'assign letter=Y'])
  try {
    await work()
  } finally {
    diskpart([`select vdisk file=${image}`, 'detach vdisk'])
    rmSync(image, { force: true })
  }
}

test('an internal disk with exFAT is scanned through its folders', async () => {
  await onDisk('exfat', 500, async () => {
    put('Y:\\')
    const refused = await agent.service('scan.start', { letter: 'Y' })
    expect(refused).toMatchObject({ ok: false, code: 'odmowa' })
    const { view, ms } = await walk('Y:\\', 'exfat')
    report('Y: exFAT', view, ms)
    expect(view.s.header).toMatchObject({ source: 'walk', volume: { fs: 'exFAT', kind: 'internal', label: 'RSEXFAT' }, skipped: [] })
    expect(view.row(0).size).toBeGreaterThanOrEqual(bytes)
    const cluster = view.s.header.volume.clusterBytes
    for (const [f, n] of FILES) expect(view.row(at(view, `Y:\\${f}`)), f).toMatchObject({ size: n, alloc: Math.ceil(n / cluster) * cluster })
    // What is left is the disk's own lists of folders and its map: a few clusters.
    const b = view.summary().balance
    expect(b.unexplained).toBeGreaterThanOrEqual(0)
    expect(b.unexplained).toBeLessThan(16 * cluster)
  })
})

test('a disk with ReFS: two names of one file count once, and copies may share their place', async () => {
  await onDisk('refs', 10_000, async () => {
    // More than ReFS keeps for itself, so that place shared by the copies shows in the balance.
    const size = 700 * 1024 * 1024
    mkdirSync('Y:\\biblioteka')
    writeFileSync('Y:\\film.bin', Buffer.alloc(size, 7))
    linkSync('Y:\\film.bin', 'Y:\\biblioteka\\film.bin')
    // The lower half of the number starts anew in every folder: these are three files, not one.
    for (const k of [1, 2, 3]) {
      mkdirSync(`Y:\\f${k}`)
      writeFileSync(`Y:\\f${k}\\plik.bin`, Buffer.alloc(1024 * 1024, k))
      copyFileSync('Y:\\film.bin', `Y:\\f${k}\\kopia.bin`)
    }
    const { view, ms } = await walk('Y:\\', 'refs')
    report('Y: ReFS', view, ms)
    expect(view.s.header).toMatchObject({ source: 'walk', volume: { fs: 'ReFS', kind: 'internal' } })
    // An account without raised rights is not let in there; nothing else may be missing.
    expect(view.s.header.skipped.filter((s) => s.path !== 'Y:\\System Volume Information\\')).toEqual([])
    expect(view.row(at(view, 'Y:\\film.bin'))).toMatchObject({ alloc: size, otherNames: 1 })
    expect(view.row(at(view, 'Y:\\biblioteka'))).toMatchObject({ alloc: 0, files: 0 })
    for (const k of [1, 2, 3]) expect(view.row(at(view, `Y:\\f${k}`))).toMatchObject({ alloc: size + 1024 * 1024, files: 2 })
    const b = view.summary().balance
    if (b.unexplained < 0) expect(b.reasons.join(' ')).toContain('mogą mieć wspólne miejsce')
  })
})

test('a network disk is scanned with the rights of the account', async () => {
  const folder = `${ROOT}\\udział`
  mkdirSync(folder)
  ps(`New-SmbShare -Name rs-test -Path '${folder}' -FullAccess (whoami) | Out-Null; net use N: \\\\localhost\\rs-test | Out-Null`)
  try {
    put('N:\\')
    const listed = await agent.ask('volumes')
    expect(listed.volumes).toEqual(expect.arrayContaining([expect.objectContaining({ letter: 'N', kind: 'network', method: 'walk' }), expect.objectContaining({ letter: 'C', kind: 'internal', system: true, method: 'mft' })]))
    const { view, ms } = await walk('N:\\', 'siec')
    report('N: sieć', view, ms)
    expect(view.summary()).toMatchObject({ files: FILES.length, folders: 2, balance: { complete: true }, volume: { kind: 'network' } })
    expect(view.row(0).size).toBe(bytes)
    for (const [f, n] of FILES) expect(view.row(at(view, `N:\\${f}`)).size, f).toBe(n)
    expect(existsSync(`N:\\${FILES[0]![0]}`)).toBe(true)
  } finally {
    ps('net use N: /delete /y | Out-Null; Remove-SmbShare rs-test -Force')
  }
})

test('two disks are scanned side by side, and the disk of Windows still adds up', async () => {
  const from = Date.now()
  const first = await agent.service('scan.start', { letter: 'C' })
  const second = await agent.service('scan.start', { letter: 'D' })
  expect([first, second], JSON.stringify([first, second])).toMatchObject([{ ok: true }, { ok: true }])
  expect(await agent.service('scan.start', { letter: 'D' })).toMatchObject({ ok: false, code: 'zajete' })
  for (const [letter, started] of [['C', first], ['D', second]] as const) {
    const end = await agent.until((l) => l.scanId === started.scanId && ['scan.done', 'scan.failed'].includes(String(l.type)), 9 * 60_000)
    expect(end, JSON.stringify(end)).toMatchObject({ type: 'scan.done' })
    const v = new ScanView(String(started.scanId), readFileSync(String(end.file)))
    report(`${letter}: obok drugiego`, v, Date.now() - from)
    const b = v.summary().balance
    expect(v.s.header.volume.letter).toBe(letter)
    expect(Math.abs(b.unexplained) / b.usedByWindows).toBeLessThanOrEqual(0.001)
    expect(await agent.service('scan.release', { scanId: started.scanId })).toMatchObject({ ok: true })
  }
})

test('a cancelled scan says so and leaves the way free for the next one', async () => {
  const started = await agent.service('scan.start', { letter: 'C' })
  expect(started.ok).toBe(true)
  const second = await agent.service('scan.start', { letter: 'C' })
  expect(second).toMatchObject({ ok: false, code: 'zajete' })
  expect(await agent.service('scan.cancel', { scanId: started.scanId })).toMatchObject({ ok: true })
  await agent.until((l) => l.scanId === started.scanId && l.type === 'scan.cancelled')
  expect(existsSync(`${REAL.data}\\scans\\${started.scanId}.rss`)).toBe(false)
})
