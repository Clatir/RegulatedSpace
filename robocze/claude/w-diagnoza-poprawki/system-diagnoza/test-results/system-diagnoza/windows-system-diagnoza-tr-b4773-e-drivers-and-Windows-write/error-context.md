# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-diagnoza.spec.ts >> troubles.list: a real crash and what the drivers and Windows write
- Location: tests\windows\system-diagnoza.spec.ts:69:1

# Error details

```
Error: PowerShell (1): Add-Type -IgnoreWarnings -ReferencedAssemblies 'C:\rs-test\programy\helper\rs-agent.exe' -OutputAssembly 'C:\rs-test\programy\helper\rs-czasy.exe' -OutputType ConsoleApplication -TypeDefinition 'using System; using System.Diagnostics; using RegulatedSpace; public static class Czasy { public static v

#< CLIXML
<Objs Version="1.1.0.1" xmlns="http://schemas.microsoft.com/powershell/2004/04"><S S="Error">Add-Type : Could not load file or assembly 'C:\\rs-test\\programy\\helper\\rs-agent.exe' or one of its dependencies. Th_x000D__x000A_</S><S S="Error">e given assembly name or codebase was invalid. (Exception from HRESULT: 0x80131047)_x000D__x000A_</S><S S="Error">At line:2 char:1_x000D__x000A_</S><S S="Error">+ Add-Type -IgnoreWarnings -ReferencedAssemblies 'C:\rs-test\programy\h ..._x000D__x000A_</S><S S="Error">+ ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~_x000D__x000A_</S><S S="Error">    + CategoryInfo          : NotSpecified: (:) [Add-Type], FileLoadException_x000D__x000A_</S><S S="Error">    + FullyQualifiedErrorId : System.IO.FileLoadException,Microsoft.PowerShell.Commands.AddTypeCommand_x000D__x000A_</S><S S="Error"> _x000D__x000A_</S></Objs>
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
      |                             ^ Error: PowerShell (1): Add-Type -IgnoreWarnings -ReferencedAssemblies 'C:\rs-test\programy\helper\rs-agent.exe' -OutputAssembly 'C:\rs-test\programy\helper\rs-czasy.exe' -OutputType ConsoleApplication -TypeDefinition 'using System; using System.Diagnostics; using RegulatedSpace; public static class Czasy { public static v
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
  77  |     try { $p = Start-Process '${file}' -ArgumentList '${args}' -Credential $c -WindowStyle Hidden -WorkingDirectory '${SHARED}' -PassThru ${wait ? '-Wait' : ''} }
  78  |     # A program quicker than Start-Process, which then complains that there is nothing left to wait for.
  79  |     catch { if ("$_" -notmatch 'has exited') { throw } }`
  80  |   if (wait) ps(script)
  81  |   // Its output would stay open as long as the program it started runs.
  82  |   else if (spawnSync('powershell.exe', encoded(script), { stdio: 'ignore', timeout: 60_000, env: PLAIN }).status !== 0) throw new Error(`${file} nie ruszył na koncie ${a.name}`)
  83  | }
  84  | 
  85  | /** A PowerShell script on an ordinary account: what it wrote with `Say`, errors as „BŁĄD …”. */
  86  | export function psAs(a: Account, script: string, wait = true): string {
  87  |   const base = place()
  88  |   writeFileSync(`${base}.ps1`, `\ufeff$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'\nfunction Say($t) { [IO.File]::AppendAllText('${base}.txt', "$t\`n") }\ntry {\n${script}\n} catch { Say "BŁĄD $($_.Exception.GetBaseException().GetType().Name): $($_.Exception.GetBaseException().Message)" }\n`)
  89  |   start(a, 'powershell.exe', `-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ${base}.ps1`, wait)
  90  |   return wait ? (existsSync(`${base}.txt`) ? readFileSync(`${base}.txt`, 'utf8').trim() : '') : `${base}.txt`
  91  | }
  92  | 
  93  | export interface Line {
  94  |   re?: number
  95  |   ok?: boolean
  96  |   code?: string
  97  |   error?: string
  98  |   type?: string
  99  |   scanId?: string
  100 |   [key: string]: unknown
  101 | }
  102 | export interface Step {
  103 |   send: Record<string, unknown>
  104 |   wait?: string
  105 | }
  106 | 
  107 | /** rs-agent.exe on an ordinary account, step by step; the answers in order and all lines. */
  108 | export function agentAs(a: Account, build: string, steps: Step[]): { answers: Line[]; lines: Line[] } {
  109 |   const base = place()
  110 |   writeFileSync(`${base}.json`, JSON.stringify(steps))
  111 |   start(a, `${PROGRAMS}\\node.exe`, `${PROGRAMS}\\agent-steps.mjs ${exe(build, 'rs-agent')} ${base}.json ${base}.out`, true)
  112 |   if (!existsSync(`${base}.out`)) throw new Error(`rs-agent na koncie ${a.name} nic nie zapisał`)
  113 |   const r = JSON.parse(readFileSync(`${base}.out`, 'utf8')) as { lines: Line[]; error: string | null }
  114 |   if (r.error) throw new Error(`${r.error}: ${JSON.stringify(r.lines)}`)
  115 |   return { answers: r.lines.filter((l) => l.re !== undefined), lines: r.lines }
  116 | }
  117 | 
  118 | // ------------------------------------------------------------------ the agent and the pipe, as this account
  119 | 
  120 | class Talk {
  121 |   readonly lines: Line[] = []
  122 |   closed = false
  123 |   private next = 1
  124 |   private wake: (() => void)[] = []
  125 | 
  126 |   constructor(private readonly write: (text: string | Buffer) => void) {}
  127 | 
  128 |   take(line: string): void {
  129 |     this.lines.push(JSON.parse(line) as Line)
  130 |     this.stir()
  131 |   }
  132 |   end(): void {
  133 |     this.closed = true
  134 |     this.stir()
  135 |   }
  136 |   private stir(): void {
  137 |     for (const w of this.wake.splice(0)) w()
  138 |   }
  139 |   raw(text: string | Buffer): void {
  140 |     this.write(text)
  141 |   }
  142 |   async until(what: (l: Line) => boolean, ms = 60_000): Promise<Line> {
  143 |     const end = Date.now() + ms
  144 |     for (;;) {
  145 |       const found = this.lines.find(what)
```