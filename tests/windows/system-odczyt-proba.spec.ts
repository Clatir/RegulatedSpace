/** Próby zachowania Windowsa przed pisaniem kodu. Plik tymczasowy. */
import { test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { ps, sleep } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

test('próba: Edge i jego strona dodatków', async () => {
  const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  const look = (what: string): void => console.log(`${what}: ${ps(`Get-Process msedge -ErrorAction SilentlyContinue | % { "$($_.Id) okno $($_.MainWindowHandle) „$($_.MainWindowTitle)”" }; (Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | ? CommandLine -notmatch 'type=').CommandLine; exit 0`)}`)
  look('zastane')
  ps(`Get-Process msedge -ErrorAction SilentlyContinue | Stop-Process -Force; New-Item 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge' -Force | Out-Null; Set-ItemProperty 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge' HideFirstRunExperience 1 -Type DWord; exit 0`)
  for (const args of [['--profile-directory=Default', 'edge://extensions'], ['--profile-directory=Default', 'edge://extensions'], ['--profile-directory=Default', 'edge://settings']]) {
    spawn(edge, args, { stdio: 'ignore', detached: true }).unref()
    await sleep(20_000)
    look(args.join(' '))
  }
  ps(`Get-Process msedge -ErrorAction SilentlyContinue | Stop-Process -Force; Remove-Item 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge' -Recurse; exit 0`)
})
