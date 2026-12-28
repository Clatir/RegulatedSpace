# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-odczyt-proba.spec.ts >> próba: Edge i jego strona dodatków
- Location: tests\windows\system-odczyt-proba.spec.ts:8:1

# Error details

```
Error: PowerShell (1): Get-Process msedge -ErrorAction SilentlyContinue | % { "$($_.Id) okno $($_.MainWindowHandle) „$($_.MainWindowTitle)”" }; (Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | ? CommandLine -notmatch 'type=').CommandLine; exit 0

#< CLIXML
<Objs Version="1.1.0.1" xmlns="http://schemas.microsoft.com/powershell/2004/04"><S S="Error">At line:2 char:95_x000D__x000A_</S><S S="Error">+ ... entlyContinue | % { "$($_.Id) okno $($_.MainWindowHandle) „$($_.MainW ..._x000D__x000A_</S><S S="Error">+                                                                ~~_x000D__x000A_</S><S S="Error">Unexpected token '$(' in expression or statement._x000D__x000A_</S><S S="Error">At line:2 char:116_x000D__x000A_</S><S S="Error">+ ... $($_.Id) okno $($_.MainWindowHandle) „$($_.MainWindowTitle)”" }; (Get ..._x000D__x000A_</S><S S="Error">+                                                                ~~_x000D__x000A_</S><S S="Error">Unexpected token '”"' in expression or statement._x000D__x000A_</S><S S="Error">    + CategoryInfo          : ParserError: (:) [], ParentContainsErrorRecordException_x000D__x000A_</S><S S="Error">    + FullyQualifiedErrorId : UnexpectedToken_x000D__x000A_</S><S S="Error"> _x000D__x000A_</S></Objs>
```

# Test source

```ts
  1   | /** Hands and eyes of the Windows tests: PowerShell, other accounts, the service, its pipe. Windows CI only. */
  2   | import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
  3   | import { randomBytes } from 'node:crypto'
  4   | import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
  5   | import { connect, type Socket } from 'node:net'
  6   | import { join, resolve } from 'node:path'
  7   | import { createInterface } from 'node:readline'
  8   | 
  9   | export const ROOT = 'C:\\rs-test'
  10  | export const PLACE = `${ROOT}\\miejsce`
  11  | export const SHARED = `${ROOT}\\konta`
  12  | export const PROGRAMS = `${ROOT}\\programy`
  13  | 
  14  | export interface Names {
  15  |   service: string
  16  |   pipe: string
  17  |   programs: string
  18  |   data: string
  19  |   /** The folder of the build. */
  20  |   build: string
  21  | }
  22  | export const TEST: Names = { service: 'RegulatedSpaceHelperTest', pipe: 'RegulatedSpace.Helper.Test', programs: 'C:\\Program Files\\RegulatedSpace Test', data: 'C:\\ProgramData\\RegulatedSpace Test', build: 'helper-test' }
  23  | export const REAL: Names = { service: 'RegulatedSpaceHelper', pipe: 'RegulatedSpace.Helper', programs: 'C:\\Program Files\\RegulatedSpace', data: 'C:\\ProgramData\\RegulatedSpace', build: 'helper' }
  24  | 
  25  | export const exe = (build: string, name: string): string => join(PROGRAMS, build, `${name}.exe`)
  26  | export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
  27  | 
  28  | export interface Ran {
  29  |   code: number | null
  30  |   out: string
  31  | }
  32  | 
  33  | /** PowerShell 7, which starts the steps of CI, hands down its own modules; Windows PowerShell cannot load them. */
  34  | const PLAIN = { ...process.env, PSModulePath: undefined }
  35  | 
  36  | const encoded = (script: string): string[] => [
  37  |   '-NoProfile', '-OutputFormat', 'Text', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand',
  38  |   Buffer.from(`$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'; [Console]::OutputEncoding=New-Object Text.UTF8Encoding $false\n${script}\nexit 0`, 'utf16le').toString('base64')
  39  | ]
  40  | 
  41  | /** Windows PowerShell 5.1 as this account (an elevated administrator in CI); throws when the script fails. */
  42  | export function ps(script: string): string {
  43  |   const r = spawnSync('powershell.exe', encoded(script), { encoding: 'utf8', timeout: 180_000, env: PLAIN })
  44  |   // The log of CI is public: not even a password that dies with the machine belongs there.
> 45  |   if (r.status !== 0) throw new Error(`PowerShell (${r.status}): ${script.slice(0, 300)}\n${r.stdout}\n${r.stderr}`.replace(/Rs1!\w+/g, '***'))
      |                             ^ Error: PowerShell (1): Get-Process msedge -ErrorAction SilentlyContinue | % { "$($_.Id) okno $($_.MainWindowHandle) „$($_.MainWindowTitle)”" }; (Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | ? CommandLine -notmatch 'type=').CommandLine; exit 0
  46  |   return r.stdout.trim()
  47  | }
  48  | 
  49  | export function run(file: string, args: string[], env: NodeJS.ProcessEnv = {}, ms = 180_000): Ran {
  50  |   const r = spawnSync(file, args, { encoding: 'utf8', timeout: ms, env: { ...process.env, ...env }, windowsHide: true })
  51  |   return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error) : ''}` }
  52  | }
  53  | 
  54  | // ------------------------------------------------------------------ accounts
  55  | 
  56  | export interface Account {
  57  |   name: string
  58  |   word: string
  59  |   sid: string
  60  | }
  61  | 
  62  | export function makeAccount(name: string): Account {
  63  |   const word = `Rs1!${randomBytes(12).toString('hex')}`
  64  |   const sid = ps(`
  65  |     $p = ConvertTo-SecureString '${word}' -AsPlainText -Force
  66  |     if (Get-LocalUser '${name}' -ErrorAction SilentlyContinue) { Set-LocalUser '${name}' -Password $p } else { New-LocalUser '${name}' -Password $p | Out-Null; Add-LocalGroupMember -SID S-1-5-32-545 -Member '${name}' }
  67  |     (Get-LocalUser '${name}').SID.Value`)
  68  |   return { name, word, sid }
  69  | }
  70  | 
  71  | /** A name of its own per run: a new worker of Playwright would count from one again. */
  72  | const place = (): string => `${SHARED}\\${randomBytes(6).toString('hex')}`
  73  | 
  74  | function start(a: Account, file: string, args: string, wait: boolean): void {
  75  |   const script = `
  76  |     $c = New-Object PSCredential('${a.name}', (ConvertTo-SecureString '${a.word}' -AsPlainText -Force))
  77  |     $p = Start-Process '${file}' -ArgumentList '${args}' -Credential $c -WindowStyle Hidden -WorkingDirectory '${SHARED}' -PassThru ${wait ? '-Wait' : ''}`
  78  |   if (wait) ps(script)
  79  |   // Its output would stay open as long as the program it started runs.
  80  |   else if (spawnSync('powershell.exe', encoded(script), { stdio: 'ignore', timeout: 60_000, env: PLAIN }).status !== 0) throw new Error(`${file} nie ruszył na koncie ${a.name}`)
  81  | }
  82  | 
  83  | /** A PowerShell script on an ordinary account: what it wrote with `Say`, errors as „BŁĄD …”. */
  84  | export function psAs(a: Account, script: string, wait = true): string {
  85  |   const base = place()
  86  |   writeFileSync(`${base}.ps1`, `\ufeff$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'\nfunction Say($t) { [IO.File]::AppendAllText('${base}.txt', "$t\`n") }\ntry {\n${script}\n} catch { Say "BŁĄD $($_.Exception.GetBaseException().GetType().Name): $($_.Exception.GetBaseException().Message)" }\n`)
  87  |   start(a, 'powershell.exe', `-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ${base}.ps1`, wait)
  88  |   return wait ? (existsSync(`${base}.txt`) ? readFileSync(`${base}.txt`, 'utf8').trim() : '') : `${base}.txt`
  89  | }
  90  | 
  91  | export interface Line {
  92  |   re?: number
  93  |   ok?: boolean
  94  |   code?: string
  95  |   error?: string
  96  |   type?: string
  97  |   scanId?: string
  98  |   [key: string]: unknown
  99  | }
  100 | export interface Step {
  101 |   send: Record<string, unknown>
  102 |   wait?: string
  103 | }
  104 | 
  105 | /** rs-agent.exe on an ordinary account, step by step; the answers in order and all lines. */
  106 | export function agentAs(a: Account, build: string, steps: Step[]): { answers: Line[]; lines: Line[] } {
  107 |   const base = place()
  108 |   writeFileSync(`${base}.json`, JSON.stringify(steps))
  109 |   start(a, `${PROGRAMS}\\node.exe`, `${PROGRAMS}\\agent-steps.mjs ${exe(build, 'rs-agent')} ${base}.json ${base}.out`, true)
  110 |   if (!existsSync(`${base}.out`)) throw new Error(`rs-agent na koncie ${a.name} nic nie zapisał`)
  111 |   const r = JSON.parse(readFileSync(`${base}.out`, 'utf8')) as { lines: Line[]; error: string | null }
  112 |   if (r.error) throw new Error(`${r.error}: ${JSON.stringify(r.lines)}`)
  113 |   return { answers: r.lines.filter((l) => l.re !== undefined), lines: r.lines }
  114 | }
  115 | 
  116 | // ------------------------------------------------------------------ the agent and the pipe, as this account
  117 | 
  118 | class Talk {
  119 |   readonly lines: Line[] = []
  120 |   closed = false
  121 |   private next = 1
  122 |   private wake: (() => void)[] = []
  123 | 
  124 |   constructor(private readonly write: (text: string | Buffer) => void) {}
  125 | 
  126 |   take(line: string): void {
  127 |     this.lines.push(JSON.parse(line) as Line)
  128 |     this.stir()
  129 |   }
  130 |   end(): void {
  131 |     this.closed = true
  132 |     this.stir()
  133 |   }
  134 |   private stir(): void {
  135 |     for (const w of this.wake.splice(0)) w()
  136 |   }
  137 |   raw(text: string | Buffer): void {
  138 |     this.write(text)
  139 |   }
  140 |   async until(what: (l: Line) => boolean, ms = 60_000): Promise<Line> {
  141 |     const end = Date.now() + ms
  142 |     for (;;) {
  143 |       const found = this.lines.find(what)
  144 |       if (found) return found
  145 |       if (this.closed || Date.now() > end) throw new Error(`${this.closed ? 'połączenie zamknięte' : 'brak odpowiedzi'}: ${JSON.stringify(this.lines.slice(-5))}`)
```