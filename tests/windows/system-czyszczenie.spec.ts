/**
 * Cleaning on the real Windows: open owners of the files, and the cleanings Windows does after its consent, with the real
 * helper. Windows CI only: they work on the whole machine.
 */
import { expect, test } from '@playwright/test'
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { RunningApp } from '../../src/shared/clean'
import { Agent, exe, PROGRAMS, ps, REAL, ROOT, run, stopService, type Line } from './tools'

const HOME = `${ROOT}\\aplikacje`
let agent: Agent
test.beforeAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  mkdirSync(PROGRAMS, { recursive: true })
  mkdirSync(HOME, { recursive: true })
  cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  // A program with a window and a second process without one, as browsers have.
  ps(`
    Add-Type -OutputAssembly '${HOME}\\Spotify.exe' -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition '
      using System; using System.Diagnostics; using System.Threading; using System.Windows.Forms;
      static class P { [STAThread] static void Main(string[] a) {
        if (a.Length > 0 && a[0] == "pod") { Thread.Sleep(600000); return; }
        Process.Start(new ProcessStartInfo(Application.ExecutablePath, "pod") { UseShellExecute = false });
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
  await expect(async () => expect(await open('Spotify')).toEqual([{ pid: expect.any(Number), name: 'Spotify', title: 'Okno próbne', guarded: false }])).toPass({ timeout: 30_000 })
  const [app] = await open('Spotify')
  expect(alive('Spotify')).toBe(2)
  expect(await agent.ask('app.close', { pid: app!.pid })).toMatchObject({ ok: true })
  // The second process stays and still holds the files: it is the program now.
  await expect(async () => expect(await open('Spotify')).toMatchObject([{ name: 'Spotify', title: null }])).toPass({ timeout: 30_000 })
  const [left] = await open('Spotify')
  expect(await agent.ask('app.close', { pid: left!.pid })).toMatchObject({ ok: false, code: 'brak' })
  expect(await agent.ask('app.kill', { pid: app!.pid })).toMatchObject({ ok: false, code: 'brak' })
  expect(await agent.ask('app.kill', { pid: left!.pid })).toMatchObject({ ok: true })
  await expect(async () => expect(alive('Spotify')).toBe(0)).toPass({ timeout: 30_000 })
})

test('ending a program ends the ones below it', async () => {
  start('Discord')
  await expect(async () => expect(alive('Discord')).toBe(2)).toPass({ timeout: 30_000 })
  const [app] = await open('Discord')
  expect(await agent.ask('app.kill', { pid: app!.pid })).toMatchObject({ ok: true })
  await expect(async () => expect(alive('Discord')).toBe(0)).toPass({ timeout: 30_000 })
})

test('only the owners of the catalog can be asked about, and only what was shown can be closed', async () => {
  start('OneDrive')
  await expect(async () => expect(alive('OneDrive')).toBe(2)).toPass({ timeout: 30_000 })
  expect(await agent.ask('app.list', { names: ['OneDrive'] })).toMatchObject({ ok: false, code: 'argument' })
  expect(await agent.ask('app.list', {})).toMatchObject({ ok: false, code: 'argument' })
  const pid = Number(ps(`@(Get-Process OneDrive | Where-Object { $_.Path -like '${HOME}\\*' })[0].Id`))
  for (const cmd of ['app.close', 'app.kill']) for (const p of [pid, 4, 0, -1, process.pid]) expect(await agent.ask(cmd, { pid: p })).toMatchObject({ ok: false, code: 'brak' })
  expect(alive('OneDrive')).toBe(2)
})

/** The ticket, the consent (none is shown on the machine of CI) and what was won, as the window asks for them. */
async function clean(what: string, args: Record<string, unknown> = {}): Promise<{ done: Line; freed: unknown }> {
  const t = await agent.service('clean.ticket', { what, ...args })
  expect(t, JSON.stringify(t)).toMatchObject({ ok: true, ticketId: expect.stringMatching(/^[0-9a-f]{32}$/), summary: expect.stringContaining('bez cofnięcia') })
  const from = Date.now()
  const done = await agent.ask('admin.run', { ticketId: t.ticketId, summary: t.summary }, 9 * 60_000)
  const won = await agent.service('clean.result', { ticketId: t.ticketId })
  console.log(`${what}: ${Math.round((Date.now() - from) / 1000)} s, ${JSON.stringify(done)}, zwolnione ${String(won.freed)}`)
  // Read once: the number is not kept.
  expect((await agent.service('clean.result', { ticketId: t.ticketId })).freed).toBeUndefined()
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

  expect((await clean('recycle-bin', { bins: [{ letter: 'C', seenAt: Date.now() + 1000 }] })).done).toMatchObject({ ok: true })
  expect(inBin()).toEqual([])
  for (const bins of [undefined, [], [{ letter: 'C' }], [{ letter: '..', seenAt }], [{ letter: 'C', seenAt }, { letter: 'C', seenAt }]]) expect(await agent.service('clean.ticket', { what: 'recycle-bin', bins })).toMatchObject({ ok: false, code: 'argument' })
  for (const what of ['', 'purge', 'reset-base', null]) expect(await agent.service('clean.ticket', { what })).toMatchObject({ ok: false, code: 'argument' })
})

test('the previous Windows goes through the tool of Windows, or it is said that it stayed', async () => {
  expect((await clean('windows-old')).done).toMatchObject({ ok: false, code: 'brak', error: expect.stringContaining('nie ma już') })
  mkdirSync('C:\\Windows.old\\Windows\\System32', { recursive: true })
  writeFileSync('C:\\Windows.old\\Windows\\System32\\stary.dll', Buffer.alloc(3 * 1024 * 1024, 1))
  const { done } = await clean('windows-old')
  expect(existsSync('C:\\Windows.old')).toBe(done.ok !== true)
  // The selection made for this one run is gone from the registry.
  expect(ps(`@(Get-ChildItem 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VolumeCaches' | Where-Object { $_.GetValue('StateFlags7413') -ne $null }).Count`)).toBe('0')
  rmSync('C:\\Windows.old', { recursive: true, force: true })
})

test('the store of components is cleaned by DISM', async () => {
  const { done, freed } = await clean('component-cleanup')
  expect(done, JSON.stringify(done)).toMatchObject({ ok: true })
  if (freed !== undefined) expect(freed).toBeGreaterThanOrEqual(0)
})
