/**
 * A measurement, not a test of the program: when does Windows put together the environment of a program it starts after its
 * consent (uwaga 3 of the review before 1.0.0)? And what rights the folders of the task scheduler have (uwaga 7).
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { ROOT, SHARED, makeAccount, prepare, ps, psAs, run, sleep } from './tools'

test.skip(process.platform !== 'win32', 'tylko Windows')

const TOOL = `${ROOT}\\zgoda\\zgoda.exe`
const POLICY = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System'
const FRAMEWORK = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319'
const read = (f: string): string => (existsSync(f) ? readFileSync(f, 'utf8') : '')

test('pomiar zgody: kiedy powstają zmienne programu z uprawnieniami', async () => {
  prepare()
  mkdirSync(`${ROOT}\\zgoda`, { recursive: true })
  const built = run(`${FRAMEWORK}\\csc.exe`, ['/nologo', '/codepage:65001', `/out:${TOOL}`, ...['UIAutomationClient', 'UIAutomationTypes', 'WindowsBase'].map((n) => `/r:${FRAMEWORK}\\WPF\\${n}.dll`), 'helper\\tests\\consent-windows\\Consent.cs'])
  expect(built.code, built.out).toBe(0)
  const a = makeAccount('rs-zarzadca')
  ps(`if (-not (Get-LocalGroupMember -SID S-1-5-32-544 | Where-Object { $_.SID.Value -eq '${a.sid}' })) { Add-LocalGroupMember -SID S-1-5-32-544 -Member '${a.name}' }`)
  console.log(ps(`$p = Get-ItemProperty '${POLICY}'; "EnableLUA $($p.EnableLUA), ConsentPromptBehaviorAdmin $($p.ConsentPromptBehaviorAdmin), PromptOnSecureDesktop $($p.PromptOnSecureDesktop), FilterAdministratorToken $($p.FilterAdministratorToken)"; "ja $([Security.Principal.WindowsIdentity]::GetCurrent().User.Value), sesja $((Get-Process -Id $PID).SessionId), $([Environment]::OSVersion.VersionString)"`))
  const was = ps(`$p = Get-ItemProperty '${POLICY}'; "$($p.ConsentPromptBehaviorAdmin) $($p.PromptOnSecureDesktop)"`).split(' ')
  const session = ps(`(Get-Process -Id $PID).SessionId`)
  /** One consent: the account asks, `during` happens while the window waits (or 300 ms after the question, without a window). */
  const measure = async (name: string, window: boolean): Promise<string> => {
    const base = `${SHARED}\\zgoda-${name}`, [log, go, out] = [`${base}.log`, `${base}.go`, `${base}.txt`]
    const variable = (n: string, value: string | null): void => {
      ps(`$k = 'Registry::HKEY_USERS\\${a.sid}\\Environment'; if (-not (Test-Path $k)) { New-Item $k -Force | Out-Null }; ${value === null ? `Remove-ItemProperty $k '${n}' -ErrorAction SilentlyContinue` : `Set-ItemProperty $k '${n}' '${value}'`}`)
    }
    writeFileSync(log, '')
    // The profile of the account has to be loaded for its variables; a waiting program keeps it so.
    const keep = `${base}.cmd`
    writeFileSync(keep, `@echo off\r\n:czekaj\r\nif not exist "${base}.pytaj" (ping -n 1 127.0.0.1 >nul & goto czekaj)\r\n"${TOOL}" ask "${log}" "${TOOL}" "child ${out}"\r\n`)
    // Without pipes of ours: the program would hold them open for as long as it runs.
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$c = New-Object PSCredential('${a.name}', (ConvertTo-SecureString $env:RS_WORD -AsPlainText -Force)); Start-Process 'cmd.exe' -ArgumentList '/c ${keep}' -Credential $c -LoadUserProfile -WindowStyle Hidden -WorkingDirectory '${SHARED}'`], { stdio: 'ignore', timeout: 60_000, env: { ...process.env, PSModulePath: undefined, RS_WORD: a.word } })
    for (let i = 0; i < 50 && ps(`Test-Path 'Registry::HKEY_USERS\\${a.sid}'`) !== 'True'; i++) await sleep(200)
    variable('RS_PRZED', 'tak')
    variable('RS_W_TRAKCIE', null)
    if (window) {
      console.log(run('schtasks.exe', ['/create', '/f', '/tn', 'RS zgoda', '/ru', 'SYSTEM', '/sc', 'once', '/st', '00:00', '/tr', `${TOOL} desk ${session} ${log} ${go}`]).out, run('schtasks.exe', ['/run', '/tn', 'RS zgoda']).out)
      for (let i = 0; i < 50 && !read(log).includes('czuwa'); i++) await sleep(200)
    }
    writeFileSync(`${base}.pytaj`, '')
    if (window) for (let i = 0; i < 400 && !/okno zgody czeka|nie było|BŁĄD/.test(read(log)); i++) await sleep(250)
    variable('RS_W_TRAKCIE', 'tak')
    // Windows keeps the variables of each of its sessions in a key of their own: are they read then too?
    ps(`$k = [Microsoft.Win32.Registry]::Users.CreateSubKey('${a.sid}\\Volatile Environment\\${session}', 'ReadWriteSubTree', 'Volatile'); $k.SetValue('RS_SESJA', 'tak'); $k.Close()`)
    await sleep(1000)
    writeFileSync(go, '')
    for (let i = 0; i < 240 && !read(out) && !read(log).includes('zgody nie ma'); i++) await sleep(250)
    const said = `=== ${name}\n${read(log)}${read(out)}`
    console.log(said)
    if (window) run('schtasks.exe', ['/delete', '/f', '/tn', 'RS zgoda'])
    return read(out)
  }
  try {
    const silent = await measure('bez-okna', false)
    expect.soft(silent).toContain('RS_PRZED=')
    ps(`Set-ItemProperty '${POLICY}' ConsentPromptBehaviorAdmin 5; Set-ItemProperty '${POLICY}' PromptOnSecureDesktop 0`)
    const asked = await measure('z-oknem', true)
    expect.soft(asked).toContain('RS_W_TRAKCIE=')
  } finally {
    ps(`Set-ItemProperty '${POLICY}' ConsentPromptBehaviorAdmin ${was[0] || 5}; Set-ItemProperty '${POLICY}' PromptOnSecureDesktop ${was[1] || 1}`)
  }
})

test('pomiar zgody: prawa folderów harmonogramu', () => {
  prepare()
  const stranger = makeAccount('rs-obcy')
  const sd = `function Sd($f) { $s.GetFolder($f).GetSecurityDescriptor(7) }`
  console.log(ps(`$s = New-Object -ComObject Schedule.Service; $s.Connect(); ${sd}; "korzeń: $(Sd '\\')"; "plik: $((Get-Acl C:\\Windows\\System32\\Tasks).Sddl)"
    $s.GetFolder('\\').CreateFolder('RS proba admin', $null) | Out-Null; "administrator: $(Sd '\\RS proba admin')"; "plik: $((Get-Acl 'C:\\Windows\\System32\\Tasks\\RS proba admin').Sddl)"`))
  console.log(psAs(stranger, `$s = New-Object -ComObject Schedule.Service; $s.Connect(); ${sd}; $s.GetFolder('\\').CreateFolder('RS proba obcy', $null) | Out-Null; Say "obcy: $(Sd '\\RS proba obcy')"`))
  console.log(ps(`"plik: $((Get-Acl 'C:\\Windows\\System32\\Tasks\\RS proba obcy' -ErrorAction SilentlyContinue).Sddl)"
    $s = New-Object -ComObject Schedule.Service; $s.Connect(); ${sd}
    $xml = '<?xml version="1.0" encoding="UTF-16"?><Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><Triggers/><Actions><Exec><Command>C:\\Windows\\System32\\where.exe</Command></Exec></Actions></Task>'
    foreach ($f in 'RS proba admin', 'RS proba obcy') { try { $s.GetFolder("\\$f").RegisterTask('zadanie', $xml, 2, $null, $null, 3, 'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FRFX;;;BU)') | Out-Null; "zadanie w $f : $($s.GetFolder("\\$f").GetTask('zadanie').GetSecurityDescriptor(7))" } catch { "BŁĄD $f $_" } }`))
  for (const f of ['RS proba admin', 'RS proba obcy']) {
    console.log(`${f}, usunięcie przez obcego: ${psAs(stranger, `$s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\${f}').DeleteTask('zadanie', 0); Say 'usunięte'`)}`)
  }
  // Can a folder of somebody else be taken over, and does the task in it keep its rights?
  console.log(ps(`$s = New-Object -ComObject Schedule.Service; $s.Connect(); ${sd}; $f = $s.GetFolder('\\RS proba obcy')
    foreach ($d in 'O:SYG:SYD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FRFX;;;BU)', 'O:BAG:SYD:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FRFX;;;BU)', 'D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FRFX;;;BU)') { try { $f.SetSecurityDescriptor($d, 0); "ustawione $d" } catch { "BŁĄD $d : $_" }; "teraz: $(Sd '\\RS proba obcy')"; "plik: $((Get-Acl 'C:\\Windows\\System32\\Tasks\\RS proba obcy').Sddl)" }`))
  console.log(`po przejęciu, usunięcie przez obcego: ${psAs(stranger, `$s = New-Object -ComObject Schedule.Service; $s.Connect(); $s.GetFolder('\\RS proba obcy').DeleteTask('zadanie', 0); Say 'usunięte'`)}`)
  ps(`$s = New-Object -ComObject Schedule.Service; $s.Connect(); foreach ($f in 'RS proba admin', 'RS proba obcy') { foreach ($t in $s.GetFolder("\\$f").GetTasks(1)) { $s.GetFolder("\\$f").DeleteTask($t.Name, 0) }; $s.GetFolder('\\').DeleteFolder($f, 0) }`)
})
