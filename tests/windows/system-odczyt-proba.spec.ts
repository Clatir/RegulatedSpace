/** Próby zachowania Windowsa przed pisaniem kodu. Plik tymczasowy. */
import { expect, test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { cpSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Agent, agentAs, makeAccount, prepare, PROGRAMS, ps, ROOT, run, sleep } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

const HOME = `${ROOT}\\proba`
const BLOCKED = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Shell Extensions\\Blocked'

test('próba: dodatek Eksploratora zablokowany na koncie', () => {
  mkdirSync(HOME, { recursive: true })
  const r = run('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe', ['/nologo', '/target:library', '/codepage:65001', `/out:${HOME}\\RsAddon.dll`, 'helper\\tests\\slow-windows\\Addon.cs'])
  expect(r.code, r.out).toBe(0)
  const [a, b] = ['{7A1F0C52-51D0-4A0E-9A53-0D5A5B0F1C01}', '{7A1F0C52-51D0-4A0E-9A53-0D5A5B0F1C02}']
  const file = `file:///${HOME.replaceAll('\\', '/')}/RsAddon.dll`
  ps(`
    $c = 'HKLM:\\SOFTWARE\\Classes'
    foreach ($x in @('${a}', 'RsAddon.OnFile', '${HOME}'), @('${b}', 'RsAddon.OnFolder', '')) {
      $k = "$c\\CLSID\\$($x[0])"
      New-Item "$k\\InprocServer32" -Force | Out-Null
      Set-Item -LiteralPath $k 'RS dodatek'
      Set-Item -LiteralPath "$k\\InprocServer32" 'mscoree.dll'
      foreach ($v in @('ThreadingModel', 'Both'), @('Class', $x[1]), @('Assembly', 'RsAddon, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null'), @('RuntimeVersion', 'v4.0.30319'), @('CodeBase', '${file}')) { Set-ItemProperty -LiteralPath "$k\\InprocServer32" $v[0] $v[1] }
    }
    [Microsoft.Win32.Registry]::SetValue('HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\*\\shellex\\ContextMenuHandlers\\RsDodatek', '', '${a}')
    [Microsoft.Win32.Registry]::SetValue('HKEY_LOCAL_MACHINE\\SOFTWARE\\Classes\\Directory\\shellex\\ContextMenuHandlers\\RsDodatek', '', '${b}')
    New-Item '${HOME}\\folder' -ItemType Directory -Force | Out-Null; Set-Content '${HOME}\\plik.txt' x`)
  const verbs = `function Verbs($n) { $s = New-Object -ComObject Shell.Application; ($s.NameSpace('${HOME}').ParseName($n).Verbs() | % { $_.Name }) -join '|' }; function Both { "$(Verbs 'plik.txt') ## $(Verbs 'folder')" }`
  const on = ps(`${verbs}; Both`)
  console.log(`przed: ${on}`)
  console.log(`w jednym procesie:\n${ps(`${verbs}; Both; New-Item '${BLOCKED}' -Force | Out-Null; Set-ItemProperty '${BLOCKED}' '${a}' ''; Both; Set-ItemProperty '${BLOCKED}' '${b}' ''; Both; Remove-ItemProperty '${BLOCKED}' '${a}'; Both`)}`)
  console.log(`nowy proces, zablokowany folder: ${ps(`${verbs}; Both`)}`)
  ps(`Remove-ItemProperty '${BLOCKED}' '${b}'; Set-ItemProperty '${BLOCKED}' '${a.toLowerCase()}' ''`)
  console.log(`nowy proces, zablokowany plik (małe litery): ${ps(`${verbs}; Both`)}`)
  ps(`Remove-Item '${BLOCKED}' -Force`)
  console.log(`odblokowane: ${ps(`${verbs}; Both`)}`)
  expect(on).toContain('RS na pliku')
})

test('próba: przeglądarki i strona dodatków', async () => {
  const exes = JSON.parse(ps(`$r = @{}; foreach ($n in 'chrome', 'msedge', 'firefox') { foreach ($h in 'HKLM', 'HKCU') { $k = Get-Item "$($h):\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\$n.exe" -ErrorAction SilentlyContinue; if ($k) { $r[$n] = $k.GetValue('') } } }; $r | ConvertTo-Json`)) as Record<string, string>
  console.log(JSON.stringify(exes))
  const titles = (): string => ps(`Get-Process chrome, msedge, firefox -ErrorAction SilentlyContinue | ? MainWindowTitle | % { "$($_.Name): $($_.MainWindowTitle)" }`)
  const go = async (name: string, args: string[]): Promise<void> => {
    if (!exes[name]) { console.log(`brak ${name}`); return }
    for (const n of [1, 2]) {
      spawn(exes[name]!.replaceAll('"', ''), args, { stdio: 'ignore', detached: true }).unref()
      await sleep(15_000)
      console.log(`${name} ${n}: ${titles()}`)
    }
  }
  await go('chrome', ['--profile-directory=Default', 'chrome://extensions/'])
  await go('msedge', ['--profile-directory=Default', 'edge://extensions/'])
  ps(`$p = "$env:APPDATA\\Mozilla\\Firefox\\Profiles\\rs.proba"; New-Item $p -ItemType Directory -Force | Out-Null`)
  await go('firefox', ['-profile', `${process.env.APPDATA}\\Mozilla\\Firefox\\Profiles\\rs.proba`, 'about:addons'])
  ps(`Get-Process chrome, msedge, firefox -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; exit 0`)
})

test('próba: koszt próbki procesów', async () => {
  mkdirSync(PROGRAMS, { recursive: true })
  cpSync(resolve('build/helper'), join(PROGRAMS, 'helper'), { recursive: true })
  const agent = Agent.open('helper')
  try {
    const cpu = (): number => Number(ps(`[Globalization.CultureInfo]::CurrentCulture = 'en-US'; (Get-Process -Id ${agent.child.pid}).TotalProcessorTime.TotalMilliseconds`))
    let rows = 0
    const cost = async (n: number): Promise<number> => {
      const before = cpu()
      for (let i = 0; i < n; i++) rows = ((await agent.ask('processes.sample', { ms: 500 })).rows as unknown[]).length
      return (cpu() - before) / n
    }
    console.log(`koszt próbki: pierwsza ${await cost(1)} ms, następne ${await cost(20)} ms i ${await cost(20)} ms, procesów ${rows}`)
  } finally {
    await agent.close()
  }
  console.log(ps(`query session; exit 0`))
  console.log(`sesja testu ${ps('(Get-Process -Id $PID).SessionId')}`)
})

test('próba: co zwykłe konto widzi o procesach', () => {
  prepare()
  const who = makeAccount('rs-proba')
  const rows = agentAs(who, 'helper', [{ send: { cmd: 'processes.sample', ms: 500 } }]).answers[0]!.rows as { name: string; program: string | null }[]
  console.log(`bez ścieżki: ${rows.filter((r) => !r.program).map((r) => r.name).join(', ')}`)
})
