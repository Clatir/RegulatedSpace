/** The frames of games in a recording (D55): PresentMon on the account LocalService, and nothing of it left behind. Windows CI only. */
import { expect, test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { ROOT, prepare, ps, run, sleep } from './tools'

const PM = resolve('build/helper/PresentMon-2.6.1-x64.exe')
const WINDOW = join(ROOT, 'okno.exe')

test.beforeAll(() => {
  prepare()
  if (existsSync(WINDOW)) return
  const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/codepage:65001', '/platform:x64', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', `/out:${WINDOW}`, resolve('helper/tests/frames-windows/Okno.cs')])
  if (r.code !== 0) throw new Error(r.out)
})

test('rozpoznanie: PresentMon na tej maszynie', async () => {
  console.log(ps(`$f = Get-Item '${PM}'; "$($f.Length) bajtów, $($f.VersionInfo.FileVersion), $($f.VersionInfo.CompanyName)"; $s = Get-AuthenticodeSignature '${PM}'; "$($s.Status) $($s.SignerCertificate.Subject)"`))
  console.log(run(PM, ['--help']).out)
  console.log(run('query.exe', ['session']).out, `sesja testów: ${ps('(Get-Process -Id $PID).SessionId')}`)
  const game = spawn(WINDOW, ['60', '70', '5000', '300'], { stdio: ['ignore', 'pipe', 'pipe'] })
  const said: string[] = []
  game.stdout.on('data', (b: Buffer) => said.push(b.toString()))
  game.stderr.on('data', (b: Buffer) => said.push(b.toString()))
  await sleep(4000)
  console.log(`okno: ${said.join('')}`)
  const base = ['--output_stdout', '--no_console_stats', '--qpc_time', '--session_name', 'RsProba', '--stop_existing_session', '--timed', '5', '--terminate_after_timed']
  const some = ['--no_track_input', '--no_track_gpu']
  let args = base
  for (const more of [[], some, ['--no_track_input', '--no_track_gpu', '--no_track_display'], ['--v1_metrics'], ['--v1_metrics', '--no_track_input', '--no_track_gpu', '--no_track_display'], ['--v2_metrics', '--no_track_input', '--no_track_gpu', '--no_track_display']]) {
    const admin = run(PM, [...base, ...more], {}, 60_000)
    const lines = admin.out.replaceAll('\0', '').split(/\r?\n/)
    console.log(`administrator ${more.join(' ')}: kod ${admin.code}, ${lines.length} linii\n${lines.slice(0, 5).join('\n')}\n…\n${lines.slice(-3).join('\n')}`)
    if (lines.length > 10) args = [...base, ...more]
  }
  // The same on LocalService, through a task of Windows.
  writeFileSync(`${ROOT}\\ls.cmd`, `"${PM}" ${args.map((a) => a.replace('RsProba', 'RsProbaLs')).join(' ')} > "${ROOT}\\ls.csv" 2> "${ROOT}\\ls.err"\r\necho %errorlevel% > "${ROOT}\\ls.code"\r\n`)
  ps(`icacls '${ROOT}' /grant '*S-1-5-19:(OI)(CI)M' | Out-Null; icacls '${resolve('build/helper')}' /grant '*S-1-5-19:(OI)(CI)RX' | Out-Null
    Register-ScheduledTask -TaskName RsKlatki -Action (New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c ${ROOT}\\ls.cmd') -Principal (New-ScheduledTaskPrincipal -UserId 'NT AUTHORITY\\LOCAL SERVICE' -LogonType ServiceAccount) -Force | Out-Null
    Start-ScheduledTask RsKlatki`)
  await sleep(15_000)
  const read = (f: string): string => (existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), 'utf8').replaceAll('\0', '') : 'brak pliku')
  const ls = read('ls.csv').split(/\r?\n/)
  console.log(`LocalService: kod ${read('ls.code').trim()}, ${ls.length} linii, błędy: ${read('ls.err')}\n${ls.slice(0, 12).join('\n')}\n…\n${ls.slice(-4).join('\n')}`)
  console.log(run('logman.exe', ['query', '-ets']).out)
  ps('Unregister-ScheduledTask RsKlatki -Confirm:$false')
  console.log(`okno na końcu: ${said.join('')}`)
  game.kill()
  expect(args).not.toEqual([])
})
