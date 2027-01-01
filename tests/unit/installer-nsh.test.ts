// adapted from RD tests/unit/installer-close.test.ts @ 36452d6
/**
 * The installer's own steps (resources/installer.nsh). Everywhere: what the script must and must not do, read from its
 * text. Windows: its PowerShell runs against stand-in processes in a temporary folder (nothing is installed).
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNetBooks } from '../../src/main/quarantine/netBooks'

const nsh = readFileSync('resources/installer.nsh', 'utf8').replace(/\r\n/g, '\n')

/** A macro's body without its comments. */
function macro(name: string): string {
  const m = new RegExp(`^!macro ${name}\\b[^\\n]*\\n([\\s\\S]*?)^!macroend`, 'm').exec(nsh)
  if (!m) throw new Error(`installer.nsh: brak makra ${name}`)
  return m[1]!.replace(/^\s*;.*$/gm, '')
}

/** A !define's text as NSIS writes it into the command line: lines joined, the defines in it expanded, `$$` = `$`. */
function defined(name: string): { raw: string; text: string } {
  const m = new RegExp(`^!define ${name} "((?:[^"\\n\\\\]|\\\\\\n|\\\\)*)"`, 'm').exec(nsh)
  if (!m) throw new Error(`installer.nsh: brak definicji ${name}`)
  const raw = m[1]!.replace(/\\\n[ \t]*/g, '').replace(/\$\{(RS_PS_\w+)\}/g, (_, inner: string) => defined(inner).raw)
  return { raw, text: raw.replace(/\$\$/g, '$') }
}

describe('zamykanie działającego programu', () => {
  it('najpierw prosi, zabija dopiero to, co zostało', () => {
    const body = macro('customCheckAppRunning')
    expect(body).not.toMatch(/KILL_PROCESS|FIND_PROCESS/)
    expect(body.indexOf('rsCloseApp')).toBeGreaterThan(-1)
    expect(body.indexOf('rsKillProcess')).toBeGreaterThan(body.indexOf('rsCloseApp'))
    expect(macro('rsCloseApp')).not.toMatch(/\/F /)
    expect(defined('RS_PS_CLOSE').text).not.toMatch(/Stop-Process|\/F\b|\.Kill\(/i)
  })

  it('uruchomiony ręcznie pyta, zanim zakończy program, który został; „Nie” jest domyślne i kończy instalację', () => {
    const body = macro('customCheckAppRunning')
    const asked = body.slice(body.lastIndexOf('${ifNot} ${isUpdated}'), body.indexOf('rsKillProcess'))
    // Only the first time around: „Ponów” after it is an answer already.
    expect(asked).toMatch(/^\$\{ifNot\} \$\{isUpdated\}\s*\n\s*\$\{andIf\} \$R1 = 1/)
    expect(asked).toMatch(/MB_YESNO[^\n]*MB_DEFBUTTON2[^\n]*\/SD IDYES IDYES rsEndApp\s*\n\s*Quit\s*\n\s*\$\{endIf\}\s*\n\s*rsEndApp:/)
    expect(body.indexOf('rsCloseApp')).toBeLessThan(body.lastIndexOf('${ifNot} ${isUpdated}'))
  })

  it('niepewne szukanie znaczy „działa”', () => {
    const find = macro('rsFindProcess')
    expect(find.slice(find.indexOf('tasklist'))).toMatch(/S!= "1"\s*\n\s*StrCpy \$\{_RETURN\} 0/)
  })

  it('tekst PowerShella przechodzi przez NSIS bez zmian', () => {
    for (const name of ['RS_PS_FIND', 'RS_PS_CLOSE', 'RS_PS_KILL']) {
      const { raw } = defined(name)
      expect(raw.replace(/\$\$/g, '')).not.toContain('$')
      expect(raw).not.toMatch(/["`]|\$\{/)
    }
  })
})

describe('znacznik instalacji', () => {
  it('nieudany zapis jest ponawiany, a potem przerywa instalację z komunikatem i kodem błędu', () => {
    const body = macro('customInstall')
    const end = body.slice(body.indexOf('>= 20'), body.indexOf('${loop}'))
    // Reading the error flag clears it: the success may only be decided inside the check of the open.
    expect(body).toMatch(/FileOpen[^\n]*\n\s*\$\{ifNot\} \$\{Errors\}\n\s*FileWrite[^\n]*\n\s*FileClose[^\n]*\n\s*\$\{ifNot\} \$\{Errors\}\n\s*\$\{exitDo\}\n\s*\$\{endIf\}\n\s*\$\{endIf\}/)
    expect(body.indexOf('ClearErrors')).toBeLessThan(body.indexOf('FileOpen'))
    expect(end).toMatch(/Delete "\$INSTDIR\\\$\{APP_EXECUTABLE_FILENAME\}"[\s\S]*MessageBox [^\n]*rs-installed[^\n]* \/SD IDOK\s+SetErrorLevel 2\s+Quit/)
  })
})

describe('odinstalowanie a pomocnik', () => {
  const body = macro('customUnInstall')

  it('pusty spis przenoszenia znika razem ze swoim folderem, a niepusty zostaje: pokazuje niedokończone kopie', () => {
    const file = '"$LOCALAPPDATA\\RegulatedSpace\\move.json"'
    const lines = body.split('\n').map((l) => l.trim())
    const at = lines.indexOf(`Delete ${file}`)
    expect(at).toBeGreaterThan(0)
    const before = lines.slice(lines.indexOf(`FileOpen $R1 ${file} r`), at)
    expect(before).toEqual([`FileOpen $R1 ${file} r`, '${ifNot} ${Errors}', 'FileSeek $R1 0 END $R2', 'FileClose $R1', '${if} $R2 == "0"'])
    // Without /r: whatever else lies there stays.
    expect(lines).toContain('RMDir "$LOCALAPPDATA\\RegulatedSpace"')
    expect(body).not.toMatch(/RMDir \/r "\$LOCALAPPDATA/)
  })

  it('przy aktualizacji pomocnika nie rusza', () => {
    expect(body.trim()).toMatch(/^\$\{ifNot\} \$\{isUpdated\}[\s\S]*\$\{endIf\}$/)
    // Nothing after the block: every step above belongs to it.
    let depth = 0
    const lines = body.trim().split('\n').map((l) => l.trim())
    lines.forEach((l, i) => {
      if (/^\$\{if(Not)?\}/i.test(l)) depth++
      if (/^\$\{endIf\}/i.test(l)) depth--
      if (depth === 0) expect(i).toBe(lines.length - 1)
    })
  })

  it('usuwa go rs-setup.exe tego programu i tylko przez okno zgody', () => {
    expect(nsh).toContain('!define RS_HELPER_SETUP "$INSTDIR\\resources\\helper\\rs-setup.exe"')
    const runs = body.split('\n').filter((l) => /\b(Exec|ExecWait|ExecShell|ExecShellWait|nsExec::\w+)\b/.test(l)).map((l) => l.trim())
    expect(runs).toEqual(['ExecShellWait "runas" "${RS_HELPER_SETUP}" "remove" SW_SHOWNORMAL'])
  })

  it('nie uruchamia go, gdy konto ma zmienną, która wstrzykuje kod, i mówi dlaczego; szuka tych samych co pomocnik', () => {
    expect(body).toMatch(/!insertmacro rsTrap \$R1\s+\$\{if\} \$R1 == ""\s+\$\{andIf\} \$\{FileExists\} "\$\{RS_HELPER_SETUP\}"[\s\S]*ExecShellWait/)
    const box = body.split('\n').filter((l) => l.includes('Zmienna środowiskowa $R1'))
    expect(box).toHaveLength(1)
    expect(box[0]).toContain('zostaje na komputerze')
    expect(box[0]).not.toContain('zgod')
    const look = macro('rsTrapIn')
    const known = /static bool Trap\([\s\S]*?\n {8}\}/.exec(readFileSync('helper/src/Common/Programs.cs', 'utf8'))![0]
    const names = [...known.matchAll(/"([^"]+)"/g)].map((m) => m[1]!)
    expect(names.length).toBeGreaterThan(6)
    expect([...look.matchAll(/== "([^"]+)"/g)].map((m) => m[1]!).sort()).toEqual([...names].sort())
    // A beginning is compared with exactly as many signs as it has.
    for (const n of names.filter((x) => x.endsWith('_'))) expect(look).toMatch(new RegExp(`StrCpy (\\$R\\d) \\$R9 ${n.length}\\n[\\s\\S]*?\\1 == "${n}"`))
    for (const key of ['"Environment"', '"Volatile Environment"']) expect(macro('rsTrap')).toContain(`rsTrapIn \${_RETURN} ${key}`)
  })

  it('odmowa zgody nie przerywa: żadnego Quit ani Abort, jest informacja', () => {
    expect(body).not.toMatch(/^\s*(Quit|Abort)\b/m)
    expect(body).toContain('zostaje na komputerze')
  })

  it('zmiany, które zostają w mocy po usunięciu pomocnika, są powiedziane, także niepoliczone, a odłożony folder jest nazwany', () => {
    const names = readFileSync('helper/src/Common/Names.cs', 'utf8')
    expect(names).toContain(`Folder = "${/!define RS_HELPER_FOLDER "([^"]+)"/.exec(nsh)![1]}"`)
    // The folder may stay with nothing but a log, and this program cannot look into it: rs-setup leaves the number.
    const notes = readFileSync('helper/src/Common/SetupNotes.cs', 'utf8')
    for (const [name, register] of [['ActiveChanges', 'R1'], ['UnknownChanges', 'R2']]) {
      expect(notes).toContain(`"${name}"`)
      expect(body).toContain(`ReadRegDWORD $${register} HKLM "SOFTWARE\\\${RS_HELPER_FOLDER}" "${name}"`)
    }
    expect(body).toMatch(/\$\{if\} \$R2 > 0\n[^\n]*mogła zostać w mocy, ale ich zapisu nie da się odczytać[^\n]*\n\s*\$\{elseIf\} \$R1 > 0\n[^\n]*zostają w mocy/)
    // ExecShellWait gives no exit code, so the task Windows kept is a note of rs-setup too; it is added to what else stays.
    expect(notes).toContain('"TaskLeft"')
    expect(body).toMatch(/\$\{endIf\}\n\s*ReadRegDWORD \$R1 HKLM "SOFTWARE\\\$\{RS_HELPER_FOLDER\}" "TaskLeft"\n\s*\$\{if\} \$R1 > 0\n\s*StrCpy \$R0 "\$R0W Harmonogramie zadań[^\n]*„Pomiar startu”[^\n]*"\n\s*\$\{endIf\}/)
    // Shown once for everything, and to nobody when the uninstaller is to be silent.
    expect(body).toMatch(/\$\{GetOptions\} \$R1 "\/S" \$R2\s+\$\{if\} \$\{Errors\}\s+MessageBox MB_OK\|MB_ICONINFORMATION "\$R0"/)
    expect(body).toMatch(/FindFirst \$R1 \$R2 "\$APPDATA\\\$\{RS_HELPER_FOLDER\}\.obcy-\*"\n\s*FindClose \$R1\n\s*\$\{if\} \$R2 != ""\n[^\n]*\$APPDATA\\\$R2"/)
    expect(body).not.toMatch(/FileExists\} "\$APPDATA/)
    // „Kontynuuj” in the Explorer opened from there would break the rights of the folder: it is not named.
    expect(body).not.toMatch(/\$APPDATA\\\$\{RS_HELPER_FOLDER\}(?!\.obcy)/)
  })
})

describe('odinstalowanie a kwarantanna', () => {
  const ask = macro('customUnInit')
  const look = macro('rsQuarantine')

  it('pyta, zanim cokolwiek zniknie, nie przy aktualizacji i nie w trybie cichym; „Nie” jest domyślne i kończy', () => {
    expect(ask.trim()).toMatch(/^\$\{ifNot\} \$\{isUpdated\}[\s\S]*\$\{endIf\}$/)
    expect(ask).toMatch(/GetOptions\} \$R1 "\/S" \$R2\s+\$\{if\} \$\{Errors\}\s+!insertmacro rsQuarantine \$R2\s+!insertmacro rsNetQuarantine \$R3/)
    const box = ask.split('\n').filter((l) => l.includes('MessageBox'))
    expect(box).toHaveLength(1)
    expect(box[0]).toContain('MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "W kwarantannie leżą pliki$R3. Bez programu nie da się ich przywrócić ani usunąć. Najpierw przywróć je albo usuń na ekranie „Kwarantanna”. Mimo to odinstalować program?" IDYES rsUninstallAnyway')
    // By then a one-click uninstaller is silent also for a person: with /SD Windows would answer in their place.
    expect(box[0]).not.toContain('/SD')
    expect(ask).toMatch(/IDYES rsUninstallAnyway\s+Quit\s+rsUninstallAnyway:/)
  })

  it('szuka tego samego folderu, który zakłada pomocnik, i tylko na dyskach stałych', () => {
    const names = readFileSync('helper/src/Common/Names.cs', 'utf8')
    const name = / Quarantine = "([^"]+)"/.exec(names)![1]!
    expect(name).toBe('$RegulatedSpace.Quarantine')
    const shared = /NetQuarantine = Quarantine \+ "([^"]+)"/.exec(names)![1]!
    // The disk is a fixed one before its folders are looked for: the letter of a server that is off would keep the uninstaller waiting.
    expect(look).toMatch(/GetDriveType\(t "\$R9:\\"\) i \.R7'\s+\$\{if\} \$R7 = 3\s+\$\{if\} \$\{FileExists\}/)
    for (const n of [name, name + shared]) expect(look).toContain(`\${FileExists} "$R9:\\$${n}"`)
    expect(look).toMatch(/\$\{For\} \$R8 65 90/)
  })

  it('mówi, na których dyskach sieciowych coś leży, z pliku programu, a sieci sam nie pyta', async () => {
    const net = macro('rsNetQuarantine')
    const file = /"\$APPDATA\\RegulatedSpace\\([^"]+)" r/.exec(net)![1]!
    expect(readFileSync('src/main/features.ts', 'utf8')).toContain(`'${file}'`)
    // The lines the program writes are the ones this reads.
    const start = /== '([^']+)'/.exec(net)![1]!
    expect(net).toContain(`StrCpy $R9 $R8 ${start.length}\n`)
    expect(net).toContain(`StrCpy $R9 $R8 1 ${start.length}\n`)
    const dir = mkdtempSync(join(tmpdir(), 'rs-bins-'))
    try {
      await createNetBooks({ journal: join(dir, 'j.json'), bins: join(dir, file), purges: join(dir, 'p.json'), moves: join(dir, 'm.json'), log: () => undefined }).setBins([{ share: '\\\\serwer\\dane', letter: 'Z', count: 2, things: ['siec-1', 'siec-2'] }, { share: '\\\\nas\\foto', letter: 'Y', count: 1 }])
      const lines = readFileSync(join(dir, file), 'utf8').split('\n').filter((l) => l.startsWith(start))
      expect(lines.map((l) => l[start.length])).toEqual(['Z', 'Y'])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    expect(net).toContain(' na dysku sieciowym $R')
    expect(net).toContain(' na dyskach sieciowych $R')
    // Either kind alone is enough for the question.
    expect(ask).toMatch(/\$\{if\} \$R2 != ""\s+\$\{orIf\} \$R3 != ""/)
    expect(net).not.toMatch(/GetDriveType|FileExists/)
  })

  it('gdy pomocnik zostaje z powodu kwarantanny, nie mówi, że zabrakło zgody', () => {
    const body = macro('customUnInstall')
    const stays = body.slice(body.indexOf('zostaje na komputerze'), body.indexOf('SetShellVarContext all'))
    const [quarantine, other] = stays.slice(stays.indexOf('rsQuarantine')).split('${else}')
    expect(quarantine).toContain('w kwarantannie leżą pliki')
    expect(quarantine).not.toContain('zgody')
    expect(other).toContain('zgody')
  })
})

const win = process.platform === 'win32'
const sysRoot = process.env.SystemRoot ?? 'C:\\Windows'
// The installer is a 32-bit process: its $SYSDIR\…\powershell.exe is the 32-bit one.
const wow = join(sysRoot, 'SysWOW64', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
const PS = existsSync(wow) ? wow : join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

/** A stand-in with one hidden window: WM_CLOSE writes `<marker>.closed` and ends it; the first RS_T_SWALLOW are let pass. */
const STAND_IN = `
$code = @'
using System;
using System.IO;
using System.Windows.Forms;
public class RsStandIn : NativeWindow {
  readonly string marker;
  int swallow;
  public RsStandIn(string m) { marker = m; int.TryParse(Environment.GetEnvironmentVariable("RS_T_SWALLOW"), out swallow); CreateParams cp = new CreateParams(); cp.Caption = "rs stand-in"; cp.Style = 0x00CF0000; CreateHandle(cp); }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x0010 && swallow > 0) { swallow--; File.AppendAllText(marker + ".swallowed", "WM_CLOSE\\n"); return; }
    if (m.Msg == 0x0010) { File.WriteAllText(marker + ".closed", "WM_CLOSE"); Application.ExitThread(); return; }
    base.WndProc(ref m);
  }
}
'@
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Windows.Forms
$w = New-Object RsStandIn $args[0]
[IO.File]::WriteAllText($args[0] + '.ready', 'ready')
[System.Windows.Forms.Application]::Run()
`

describe.skipIf(!win)('PowerShell instalatora na procesach zastępczych (Windows)', () => {
  let root = ''
  let inst = ''
  const children: ChildProcess[] = []

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'rs-installer-'))
    inst = join(root, "Regulated 'Space")
    mkdirSync(join(inst, 'resources', 'helper'), { recursive: true })
    writeFileSync(join(root, 'stand-in.ps1'), STAND_IN)
  })
  afterEach(async () => {
    for (const c of children.splice(0)) if (c.exitCode == null) spawnSync('taskkill', ['/F', '/PID', String(c.pid)], { stdio: 'ignore' })
    await vi.waitFor(() => rmSync(root, { recursive: true, force: true }), { timeout: 10_000, interval: 200 })
  })

  /** The app's main process (or with `--type=` one of its children), with a hidden window. */
  async function windowed(marker: string, extra: string[] = [], swallow = 0): Promise<ChildProcess> {
    const exe = join(inst, 'RegulatedSpace.exe')
    if (!existsSync(exe)) copyFileSync(join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), exe)
    const c = spawn(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(root, 'stand-in.ps1'), join(root, marker), ...extra], { stdio: 'ignore', env: { ...process.env, RS_T_SWALLOW: String(swallow) } })
    children.push(c)
    await vi.waitFor(() => expect(existsSync(join(root, `${marker}.ready`))).toBe(true), { timeout: 30_000, interval: 100 })
    return c
  }

  /** A process under the installation without any window (as rs-agent.exe): no WM_CLOSE reaches it. */
  async function windowless(name = 'rs-agent.exe'): Promise<ChildProcess> {
    const exe = join(inst, 'resources', 'helper', name)
    if (!existsSync(exe)) copyFileSync(join(sysRoot, 'System32', 'PING.EXE'), exe)
    const c = spawn(exe, ['-n', '120', '127.0.0.1'], { stdio: 'ignore' })
    children.push(c)
    await vi.waitFor(() => expect(c.pid).toBeGreaterThan(0))
    return c
  }

  const env = (extra: Record<string, string> = {}) => ({ ...process.env, RS_SETUP_INSTDIR: inst, RS_SETUP_EXE: 'RegulatedSpace.exe', RS_SETUP_WAIT_MS: '5000', RS_SETUP_SELF: '0', ...extra })

  /** One step of the script, as nsExec starts it; its exit code. */
  const step = (name: string, e: NodeJS.ProcessEnv, limit = 60_000) => spawnSync(PS, ['-NoProfile', '-NonInteractive', '-C', defined(name).text], { env: e, stdio: 'ignore', timeout: limit }).status
  const alive = (c: ChildProcess) => c.exitCode == null && c.signalCode == null

  it('program kończy się sam po prośbie, także gdy pierwszą zignorował', async () => {
    const app = await windowed('main', [], 2)
    // A term of 10 min against a limit of 2 min on the step: only the end of the process can end it in time.
    expect(step('RS_PS_CLOSE', env({ RS_SETUP_WAIT_MS: '600000' }), 120_000)).toBe(0)
    expect(readFileSync(join(root, 'main.closed'), 'utf8')).toBe('WM_CLOSE')
    await vi.waitFor(() => expect(alive(app)).toBe(false), { timeout: 5000 })
  }, 180_000)

  it('procesów potomnych nic nie zabija przed terminem', async () => {
    const renderer = await windowed('renderer', ['--type=renderer'])
    const agent = await windowless()
    expect(step('RS_PS_CLOSE', env({ RS_SETUP_WAIT_MS: '2000' }))).toBe(1)
    expect(existsSync(join(root, 'renderer.closed'))).toBe(false)
    expect(alive(renderer)).toBe(true)
    expect(alive(agent)).toBe(true)
  }, 90_000)

  it('szukanie widzi też jeden proces, nigdy samego instalatora; błąd to 2', async () => {
    expect(step('RS_PS_FIND', env())).toBe(1)
    const agent = await windowless()
    expect(step('RS_PS_FIND', env())).toBe(0)
    expect(step('RS_PS_FIND', env({ RS_SETUP_SELF: String(agent.pid) }))).toBe(1)
    const broken: NodeJS.ProcessEnv = { ...env() }
    delete broken.RS_SETUP_INSTDIR
    expect(step('RS_PS_FIND', broken)).toBe(2)
  }, 120_000)

  it('dobicie po terminie: wszystko spod instalacji poza samym instalatorem', async () => {
    const agent = await windowless()
    const self = await windowless('rs-self.exe')
    expect(step('RS_PS_KILL', env({ RS_SETUP_SELF: String(self.pid) }))).toBe(0)
    await vi.waitFor(() => expect(alive(agent)).toBe(false), { timeout: 10_000 })
    expect(alive(self)).toBe(true)
  }, 60_000)
})
