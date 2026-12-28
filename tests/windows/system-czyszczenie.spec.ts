/** Open owners of the files to be cleaned: seen, asked to close, and ended. Windows CI only. */
import { expect, test } from '@playwright/test'
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { RunningApp } from '../../src/shared/clean'
import { Agent, PROGRAMS, ps, ROOT } from './tools'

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
  agent = Agent.open('helper')
})
test.afterAll(() => {
  ps(`Get-Process Spotify, Discord, OneDrive -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '${HOME}\\*' } | Stop-Process -Force`)
  agent?.close()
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
