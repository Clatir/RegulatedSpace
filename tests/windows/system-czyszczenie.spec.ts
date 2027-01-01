/**
 * Cleaning on the real Windows: open owners of the files, and the cleanings Windows does after its consent, with the real
 * helper. Windows CI only: they work on the whole machine.
 */
import { expect, test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { RunningApp } from '../../src/shared/clean'
import type { JournalEntry } from '../../src/shared/quarantine'
import { Agent, exe, PROGRAMS, ps, REAL, ROOT, run, sleep, stopService, type Line } from './tools'

const HOME = `${ROOT}\\aplikacje`
let agent: Agent
test.beforeAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  mkdirSync(PROGRAMS, { recursive: true })
  mkdirSync(HOME, { recursive: true })
  cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  // A program with two windows and a second process without one, as browsers have.
  ps(`
    Add-Type -OutputAssembly '${HOME}\\Spotify.exe' -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition '
      using System; using System.Diagnostics; using System.Threading; using System.Windows.Forms;
      static class P { [STAThread] static void Main(string[] a) {
        if (a.Length > 0 && a[0] == "pod") { Thread.Sleep(600000); return; }
        Process.Start(new ProcessStartInfo(Application.ExecutablePath, "pod") { UseShellExecute = false });
        new Form { Text = "Okno próbne 2" }.Show();
        Application.Run(new Form { Text = "Okno próbne" }); } }'
    foreach ($n in 'OneDrive', 'Discord') { Copy-Item '${HOME}\\Spotify.exe' "${HOME}\\$n.exe" }`)
  const r = run(exe('helper', 'rs-setup'), ['install'])
  if (r.code !== 0) throw new Error(`rs-setup install: ${r.code} ${r.out}`)
  agent = Agent.open('helper')
})
test.afterAll(async () => {
  ps(`Get-Process Spotify, Discord, OneDrive -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${HOME}\\*' } | Stop-Process -Force`)
  await agent?.close()
  await stopService(REAL)
  run(exe('helper', 'rs-setup'), ['remove'])
})

const open = async (...names: string[]): Promise<RunningApp[]> => {
  const r = await agent.ask('app.list', { names })
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true })
  return r.apps as unknown as RunningApp[]
}
const start = (name: string): void => void ps(`Start-Process '${HOME}\\${name}.exe'`)
const alive = (name: string): number => Number(ps(`@(Get-Process ${name} -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${HOME}\\*' }).Count`))

test('a program is seen once, with the title of its window, and closes when asked', async () => {
  expect(await open('Spotify', 'TiWorker')).not.toContainEqual(expect.objectContaining({ name: 'Spotify' }))
  start('Spotify')
  await expect(async () => expect(await open('Spotify')).toEqual([{ pid: expect.any(Number), born: expect.stringMatching(/^\d{18}$/), name: 'Spotify', title: expect.stringContaining('Okno próbne'), windows: 2, guarded: false }])).toPass({ timeout: 30_000 })
  const [app] = await open('Spotify')
  expect(alive('Spotify')).toBe(2)
  // The number of a program that has ended may belong to another one by now: its birth tells them apart.
  for (const born of [undefined, '', '1', `${app!.born.slice(0, -1)}${app!.born.endsWith('0') ? 1 : 0}`]) for (const cmd of ['app.close', 'app.kill']) expect(await agent.ask(cmd, { pid: app!.pid, born })).toMatchObject({ ok: false, code: 'brak' })
  expect(alive('Spotify')).toBe(2)
  expect(await agent.ask('app.close', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: true })
  // The second process stays and still holds the files: it is the program now. The first one may take a while to end after
  // its window is gone, and until then it is the program.
  let left: RunningApp | undefined
  await expect(async () => {
    const now = await open('Spotify')
    expect(now).toMatchObject([{ name: 'Spotify', title: null, windows: 0 }])
    expect(now[0]!.pid).not.toBe(app!.pid)
    left = now[0]
  }).toPass({ timeout: 60_000 })
  expect(await agent.ask('app.close', { pid: left!.pid, born: left!.born })).toMatchObject({ ok: false, code: 'brak' })
  expect(await agent.ask('app.kill', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: false, code: 'brak' })
  expect(await agent.ask('app.kill', { pid: left!.pid, born: left!.born })).toMatchObject({ ok: true })
  await expect(async () => expect(alive('Spotify')).toBe(0)).toPass({ timeout: 30_000 })
})

test('ending a program ends the ones below it', async () => {
  start('Discord')
  await expect(async () => expect(alive('Discord')).toBe(2)).toPass({ timeout: 30_000 })
  const [app] = await open('Discord')
  expect(await agent.ask('app.kill', { pid: app!.pid, born: app!.born })).toMatchObject({ ok: true })
  await expect(async () => expect(alive('Discord')).toBe(0)).toPass({ timeout: 30_000 })
})

test('only the owners of the catalog can be asked about, and only what was shown can be closed', async () => {
  start('OneDrive')
  await expect(async () => expect(alive('OneDrive')).toBe(2)).toPass({ timeout: 30_000 })
  expect(await agent.ask('app.list', { names: ['OneDrive'] })).toMatchObject({ ok: false, code: 'argument' })
  expect(await agent.ask('app.list', {})).toMatchObject({ ok: false, code: 'argument' })
  const pid = Number(ps(`@(Get-Process OneDrive | Where-Object { $_.Path -like '${HOME}\\*' })[0].Id`))
  for (const cmd of ['app.close', 'app.kill']) for (const p of [pid, 4, 0, -1, process.pid]) expect(await agent.ask(cmd, { pid: p, born: '1' })).toMatchObject({ ok: false, code: 'brak' })
  expect(alive('OneDrive')).toBe(2)
})

/** What the journal says of the cleanings, the last one first. */
const cleanings = async (): Promise<JournalEntry[]> => ((await agent.service('journal.list', { offset: 0, limit: 500 })).entries as JournalEntry[]).filter((e) => e.what === 'czyszczenie')

/**
 * The ticket, the consent (none is shown on the machine of CI) and what was won, as the window asks for them. `summary` = what
 * the journal says of it, also by what it ended with; undefined = nothing was begun, so there is no line.
 */
async function clean(what: string, args: Record<string, unknown>, said?: string | ((done: Line) => string | undefined)): Promise<{ done: Line; freed: unknown }> {
  const before = await cleanings()
  const t = await agent.service('clean.ticket', { what, ...args })
  expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ticketId: expect.stringMatching(/^[0-9a-f]{32}$/), summary: expect.stringContaining('bez cofnięcia') })
  const from = Date.now()
  const done = await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 9 * 60_000)
  const won = await agent.service('clean.result', { ticketId: t.ticketId })
  console.log(`${what}: ${Math.round((Date.now() - from) / 1000)} s, ${JSON.stringify(done)}, zwolnione ${String(won.freed)}`)
  // Read once: the number is not kept.
  expect((await agent.service('clean.result', { ticketId: t.ticketId })).freed).toBeUndefined()
  const after = await cleanings()
  const summary = typeof said === 'function' ? said(done) : said
  if (summary === undefined) expect(after).toEqual(before)
  else {
    expect(after.slice(1)).toEqual(before)
    expect(after[0]).toEqual({ id: expect.any(String), at: expect.any(Number), what: 'czyszczenie', summary, path: null, files: 0, bytes: won.freed ?? 0, ok: done.ok || done.code === 'trwa', undo: null, ...(won.freed === undefined && { unsized: true }) })
    expect(Math.abs(after[0]!.at - Date.now())).toBeLessThan(60_000)
  }
  return { done, freed: won.freed }
}

test('the bin is emptied only when nothing was thrown away after the scan', async () => {
  const account = (await agent.ask('app.list', { names: ['chrome'] })).account as string
  expect(account).toBe(ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'))
  const bin = `C:\\$Recycle.Bin\\${account}`
  const inBin = (): string[] => (existsSync(bin) ? readdirSync(bin).filter((n) => /^\$R/i.test(n)) : [])
  const throwAway = (name: string): void => {
    writeFileSync(`${HOME}\\${name}`, Buffer.alloc(5 * 1024 * 1024, 1))
    ps(`Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('${HOME}\\${name}', 'OnlyErrorDialogs', 'SendToRecycleBin')`)
  }
  throwAway('pierwszy.bin')
  expect(inBin()).toHaveLength(1)
  const seenAt = Date.now() + 1000
  await new Promise((r) => setTimeout(r, 1500))
  expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: true })
  throwAway('po-skanie.bin')
  expect(await agent.ask('bin.check', { bins: [{ letter: 'C', seenAt }] })).toMatchObject({ ok: false, code: 'odmowa' })
  expect((await clean('recycle-bin', { bins: [{ letter: 'C', seenAt }] })).done).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('nowe rzeczy') })
  expect(inBin()).toHaveLength(2)

  const all = (): Record<string, unknown> => ({ bins: [{ letter: 'C', seenAt: Date.now() + 1000 }] })
  const { done, freed } = await clean('recycle-bin', all(), 'Opróżniono Kosz na dysku C:')
  expect(done).toMatchObject({ ok: true })
  expect(freed).toBeGreaterThan(0)
  expect(inBin()).toEqual([])

  // The service is at work on the quarantine: the cleaning neither fails nor waits for it, and its line comes later.
  throwAway('przy pracy.bin')
  const before = await cleanings()
  const t = await agent.service('clean.ticket', { what: 'recycle-bin', ...all() })
  const hold = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = [IO.File]::Open('${REAL.data}\\journal\\quarantine.lock', 'OpenOrCreate', 'Read', 'None'); 'trzymam'; Start-Sleep 120`], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((go) => hold.stdout!.once('data', go))
  try {
    const from = Date.now()
    expect(await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 60_000)).toMatchObject({ ok: true })
    expect(Date.now() - from).toBeLessThan(20_000)
    expect(inBin()).toEqual([])
    expect(await cleanings()).toEqual(before)
  } finally {
    hold.kill()
    await new Promise((go) => hold.once('exit', go))
  }
  const won = (await agent.service('clean.result', { ticketId: t.ticketId })).freed
  const after = await cleanings()
  expect(after.slice(1)).toEqual(before)
  expect(after[0]).toMatchObject({ summary: 'Opróżniono Kosz na dysku C:', bytes: won ?? 0, ok: true })
  expect(await cleanings()).toEqual(after)
  expect(readdirSync(`${REAL.data}\\tickets`).filter((n) => n.endsWith('.cleaned'))).toEqual([])

  for (const bins of [undefined, [], [{ letter: 'C' }], [{ letter: '..', seenAt }], [{ letter: 'C', seenAt }, { letter: 'C', seenAt }]]) expect(await agent.service('clean.ticket', { what: 'recycle-bin', bins })).toMatchObject({ ok: false, code: 'argument' })
  for (const what of ['', 'purge', 'reset-base', null]) expect(await agent.service('clean.ticket', { what })).toMatchObject({ ok: false, code: 'argument' })
})

const OLD = 'C:\\Windows.old'
const OLD_GONE = 'Usunięto poprzedniego Windowsa z dysku C:'
const CACHES = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VolumeCaches'
const selected = (): string => ps(`@(Get-ChildItem '${CACHES}' | Where-Object { $_.GetValue('StateFlags7413') -ne $null }).Count`)
const ticketFor = (seenAt: unknown, letter: unknown = 'C', waitSeconds: unknown = 60): Promise<Line> => agent.service('clean.ticket', { what: 'windows-old', letter, seenAt, waitSeconds })
const oldWindows = (): void => {
  mkdirSync(`${OLD}\\Windows\\System32`, { recursive: true })
  writeFileSync(`${OLD}\\Windows\\System32\\stary.dll`, Buffer.alloc(3 * 1024 * 1024, 1))
}
const cleaners = (): string => ps(`@(Get-Process cleanmgr -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) -join ' '`)

test('the previous Windows is refused when it is not the one from the screen', async () => {
  const later = Date.now() + 60_000
  for (const [seenAt, letter] of [[later, null], [later, 'c'], [later, 'C:'], [undefined, 'C'], [0, 'C']]) expect(await ticketFor(seenAt, letter)).toMatchObject({ ok: false, code: 'argument' })
  for (const wait of [null, 0, 4, 3601, '60']) expect(await ticketFor(later, 'C', wait)).toMatchObject({ ok: false, code: 'argument' })
  expect(await ticketFor(later, 'D')).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('tylko z dysku z Windowsem') })
  expect(await ticketFor(later)).toMatchObject({ ok: false, code: 'brak', error: expect.stringContaining('nie ma już') })
  const before = Date.now() - 1000
  oldWindows()
  expect(await ticketFor(before)).toMatchObject({ ok: false, code: 'odmowa', error: expect.stringContaining('po skanie') })

  // Disk Cleanup would take both, and the screen showed one.
  const elsewhere = 'D:\\Windows.old'
  const also = { ok: false, code: 'odmowa', error: expect.stringContaining('na dysku D:') }
  const good = await ticketFor(later)
  expect(good).toMatchObject({ ok: true, summary: expect.stringContaining('z dysku C:') })
  mkdirSync(elsewhere)
  try {
    expect(await ticketFor(later)).toMatchObject(also)
    expect(await agent.ask('admin.run', { ticketId: good.ticketId, summary: good.summary }, 60_000)).toMatchObject(also)
  } finally {
    rmSync(elsewhere, { recursive: true, force: true })
  }
  expect(existsSync(`${OLD}\\Windows\\System32\\stary.dll`)).toBe(true)
})

/** Freezes the next Disk Cleanup in its first moments: a Windows that needs very long. Gives back its number and a way to let it go. */
function freezeNext(): Promise<{ pid: number; go: () => void }> {
  const type = `Add-Type -Namespace N -Name P -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr p); [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr p);'`
  return new Promise((done, failed) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `${type}; 'gotowe'; for ($i = 0; $i -lt 3000; $i++) { $c = Get-Process cleanmgr -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { [void][N.P]::NtSuspendProcess($c.Handle); "pid $($c.Id)"; break }; Start-Sleep -Milliseconds 20 }`], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PSModulePath: undefined } })
    let text = ''
    p.stdout.on('data', (d: Buffer) => {
      text += d.toString()
      if (/gotowe/.test(text)) ready()
      const pid = Number(/pid (\d+)/.exec(text)?.[1])
      if (pid) done({ pid, go: () => void ps(`${type}; [N.P]::NtResumeProcess((Get-Process -Id ${pid}).Handle)`) })
    })
    p.on('exit', () => failed(new Error(`Disk Cleanup did not start: ${text}`)))
  })
}
let ready = (): void => undefined

test('a Disk Cleanup that needs too long is left to work, and it is said so; the next try waits for it and is not blocked', async () => {
  test.setTimeout(9 * 60_000)
  expect(cleaners()).toBe('')
  oldWindows()
  const listening = new Promise<void>((r) => (ready = r))
  const frozen = freezeNext()
  await listening
  const first = clean('windows-old', { letter: 'C', seenAt: Date.now() + 60_000, waitSeconds: 10 }, 'Usuwanie poprzedniego Windowsa z dysku C: (Windows jeszcze pracował, gdy program przestał czekać)')
  const { pid, go } = await frozen
  try {
    const { done, freed } = await first
    expect(done).toMatchObject({ ok: false, code: 'trwa', error: expect.stringContaining('nadal sprząta w tle') })
    // It is not known yet how much was won, nobody ended the tool, and the selection is gone from the registry all the same.
    expect(freed).toBeUndefined()
    expect(existsSync(OLD)).toBe(true)
    expect(cleaners()).toBe(String(pid))
    expect(selected()).toBe('0')
    // Windows runs one at a time: a second would end at once with 0 and the folder would stay.
    const again = { letter: 'C', seenAt: Date.now() + 10 * 60_000, waitSeconds: 120 }
    expect((await clean('windows-old', again)).done).toMatchObject({ ok: false, code: 'zajete', error: expect.stringContaining('już działa') })
    expect(existsSync(OLD)).toBe(true)
    go()
    await sleep(8000)
    // Its selection was gone before it looked for one, and now it waits for a message to close.
    console.log(`po wznowieniu: cleanmgr ${cleaners()}, Windows.old ${existsSync(OLD)}`)
    if (!existsSync(OLD)) oldWindows()
    // On a busy machine Windows needs longer than the 10 s it is given (twice in 24 runs: over 18 s). The person then reads
    // „spróbuj jeszcze raz”, and that has to be enough: nothing in the journal until the try that did it.
    let last: Line
    let tries = 0
    do last = (await clean('windows-old', again, (d) => (d.code === 'zajete' ? undefined : OLD_GONE))).done
    while (last.code === 'zajete' && ++tries < 5)
    expect(last).toMatchObject({ ok: true })
    expect(existsSync(OLD)).toBe(false)
    expect(cleaners()).toBe('')
  } finally {
    ps(`Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue`)
    console.log(adminLog())
    rmSync(OLD, { recursive: true, force: true })
  }
})
const adminLog = (): string => readFileSync(`${REAL.data}\\log\\admin.log`, 'utf8').split('\n').slice(-12).join('\n')

test('the previous Windows goes through the tool of Windows, which closes by itself', async () => {
  test.setTimeout(4 * 60_000)
  oldWindows()
  // As a run that was cut off by a power failure leaves it: it must neither block the next one nor add to it.
  ps(`foreach ($n in 'Previous Installations', 'Temporary Files') { Set-ItemProperty -LiteralPath "${CACHES}\\$n" -Name StateFlags7413 -Value 2 -Type DWord }`)
  expect(selected()).toBe('2')
  try {
    const { done } = await clean('windows-old', { letter: 'C', seenAt: Date.now() + 60_000, waitSeconds: 120 }, OLD_GONE)
    expect(done).toMatchObject({ ok: true })
    expect(existsSync(OLD)).toBe(false)
    // The selection made for this one run is gone from the registry, and so is the old one.
    expect(selected()).toBe('0')
    expect(cleaners()).toBe('')
    // Not ended by rs-admin: the tool said itself that it was done.
    expect(adminLog()).toMatch(/cleanmgr\.exe: kod 0 po \d+ s/)
  } finally {
    console.log(adminLog())
    rmSync(OLD, { recursive: true, force: true })
  }
})

test('a tool that Windows could not even start has done nothing, so the journal says nothing', async () => {
  const debugged = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Image File Execution Options\\cleanmgr.exe'
  oldWindows()
  // Windows starts this instead of the program, and there is no such file.
  ps(`if (!(Test-Path -LiteralPath '${debugged}')) { New-Item -Path '${debugged}' | Out-Null }; Set-ItemProperty -LiteralPath '${debugged}' -Name Debugger -Value 'C:\\nie ma\\takiego.exe'`)
  try {
    const { done, freed } = await clean('windows-old', { letter: 'C', seenAt: Date.now() + 60_000, waitSeconds: 30 })
    expect(done).toMatchObject({ ok: false })
    expect(freed).toBeUndefined()
    expect(existsSync(OLD)).toBe(true)
    expect(selected()).toBe('0')
  } finally {
    ps(`Remove-ItemProperty -LiteralPath '${debugged}' -Name Debugger`)
    console.log(adminLog())
    rmSync(OLD, { recursive: true, force: true })
  }
})

test('things from the places of the catalog in the Windows folder go to the quarantine and come back', async () => {
  const places = ['C:\\Windows\\Temp', 'C:\\Windows\\SoftwareDistribution\\Download', 'C:\\Windows\\Logs\\DISM', 'C:\\ProgramData\\Microsoft\\Windows\\WER\\ReportQueue']
  const things = places.map((p) => `${p}\\rs-próba`)
  for (const t of things) {
    mkdirSync(t, { recursive: true })
    writeFileSync(`${t}\\plik.txt`, t)
  }
  const { items } = (await agent.ask('files.measure', { paths: things })) as unknown as { items: { path: string; record: number; seq: number; bytes: number; files: number; stamp: string; newest: number; error?: string }[] }
  expect(items.map((i) => i.error)).toEqual(things.map(() => undefined))
  for (const i of items) expect(Math.abs(i.newest - Date.now())).toBeLessThan(120_000)
  const put = await agent.service('q.put', { items: items.map(({ path, record, seq, bytes, files, stamp }) => ({ path, record, seq, bytes, files, stamp })), reason: 'Test', keep: [] })
  const results = put.results as { id?: string; error?: string }[]
  expect(results.map((r) => r.error)).toEqual(things.map(() => undefined))
  for (const t of things) expect(existsSync(t)).toBe(false)
  expect((await agent.service('q.restore', { ids: results.map((r) => r.id) })).results).toEqual(things.map((path, i) => ({ id: results[i]!.id, path })))
  for (const t of things) {
    expect(readFileSync(`${t}\\plik.txt`, 'utf8')).toBe(t)
    rmSync(t, { recursive: true })
  }
  const beside = 'C:\\Windows\\Logs\\rs-próba.txt'
  writeFileSync(beside, 'x')
  expect((await agent.ask('files.measure', { paths: [beside, 'C:\\Windows\\Temp'] })).items).toMatchObject([{ code: 'odmowa' }, { code: 'odmowa' }])
  rmSync(beside)
})

test('a database is measured with the files beside it, and what is not there is missing, not refused', async () => {
  const db = 'C:\\Windows\\Temp\\rs-próba.db'
  const set = ['', '-wal', '-shm', '-journal'].map((end) => db + end)
  for (const f of set.slice(0, 2)) writeFileSync(f, 'x')
  try {
    expect((await agent.ask('files.measure', { paths: set })).items).toMatchObject([{ path: set[0], files: 1 }, { path: set[1], files: 1 }, { path: set[2], code: 'brak' }, { path: set[3], code: 'brak' }])
    // The window asks neither for names like these beside a file of Windows itself nor for names longer than a disk can have.
    expect((await agent.ask('files.measure', { paths: ['C:\\Windows\\MEMORY.DMP-wal', `C:\\Windows\\Temp\\${'x'.repeat(250)}-journal`] })).items).toMatchObject([{ code: 'odmowa' }, { code: 'odmowa' }])
    const many = Array.from({ length: 200 }, (_, i) => `C:\\Windows\\Temp\\rs-nie-ma-${i}.db-wal`)
    const from = Date.now()
    const { items } = (await agent.ask('files.measure', { paths: many })) as unknown as { items: { code?: string }[] }
    console.log(`200 plików, których nie ma: ${Date.now() - from} ms`)
    expect(items.every((i) => i.code === 'brak')).toBe(true)
  } finally {
    for (const f of set) rmSync(f, { force: true })
  }
})

test('the store of components is cleaned by DISM', async () => {
  const { done, freed } = await clean('component-cleanup', { waitSeconds: 540 }, 'Posprzątano zastąpione wersje składników Windowsa na dysku C:')
  expect(done, JSON.stringify(done)).toMatchObject({ ok: true })
  if (freed !== undefined) expect(freed).toBeGreaterThanOrEqual(0)
})

test('a result nobody asked about does not stay', async () => {
  const freed = (): string[] => readdirSync(`${REAL.data}\\tickets`).filter((n) => n.endsWith('.freed'))
  expect(freed()).toEqual([])
  const file = `${REAL.data}\\tickets\\${'0'.repeat(32)}.freed`
  writeFileSync(file, '1')
  expect(await agent.service('clean.ticket', { what: 'component-cleanup', waitSeconds: 60 })).toMatchObject({ ok: true })
  expect(freed()).toHaveLength(1)
  ps(`(Get-Item -LiteralPath '${file}').CreationTime = (Get-Date).AddMinutes(-11)`)
  expect(await agent.service('clean.ticket', { what: 'component-cleanup', waitSeconds: 60 })).toMatchObject({ ok: true })
  expect(freed()).toEqual([])
})
