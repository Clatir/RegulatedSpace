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
  for (const driver of ['5', '1']) {
    const alone = run(WINDOW, ['60', '4'], { RS_DRIVER: driver }, 20_000)
    console.log(`samo okno, sterownik ${driver}: kod ${alone.code}\n${alone.out}`)
  }
  ps(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [System.Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object Drawing.Bitmap $b.Width, $b.Height; $g = [Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); New-Item -ItemType Directory -Force test-results\\ekran | Out-Null; $i.Save("$PWD\\test-results\\ekran\\ekran.png")`)
  const game = spawn(WINDOW, ['60', '40', '5000', '300'], { stdio: ['ignore', 'pipe', 'pipe'] })
  const said: string[] = []
  game.stdout.on('data', (b: Buffer) => said.push(b.toString()))
  game.stderr.on('data', (b: Buffer) => said.push(b.toString()))
  await sleep(4000)
  console.log(`okno: ${said.join('')}`)
  const args = ['--output_stdout', '--no_console_stats', '--qpc_time', '--no_track_input', '--no_track_gpu', '--session_name', 'RsProba', '--stop_existing_session', '--timed', '8', '--terminate_after_timed']
  const admin = run(PM, args, {}, 60_000)
  const text = admin.out.replaceAll('\0', '')
  console.log(`dwm: ${ps(`(Get-Process dwm, explorer -ErrorAction SilentlyContinue | % { $_.Name + ' ' + $_.Id + ' ' + $_.SessionId }) -join ', '`)}`)
  const lines = text.split(/\r?\n/)
  console.log(`administrator: kod ${admin.code}, ${lines.length} linii\n${lines.slice(0, 12).join('\n')}\n…\n${lines.slice(-4).join('\n')}`)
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
  expect(admin.code).toBe(0)
})
