/** Hands and eyes of the Windows tests: PowerShell, other accounts, the service, its pipe. Windows CI only. */
import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { connect, type Socket } from 'node:net'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'

export const ROOT = 'C:\\rs-test'
export const PLACE = `${ROOT}\\miejsce`
export const SHARED = `${ROOT}\\konta`
export const PROGRAMS = `${ROOT}\\programy`

export interface Names {
  service: string
  pipe: string
  programs: string
  data: string
  /** The folder of the build. */
  build: string
}
export const TEST: Names = { service: 'RegulatedSpaceHelperTest', pipe: 'RegulatedSpace.Helper.Test', programs: 'C:\\Program Files\\RegulatedSpace Test', data: 'C:\\ProgramData\\RegulatedSpace Test', build: 'helper-test' }
export const REAL: Names = { service: 'RegulatedSpaceHelper', pipe: 'RegulatedSpace.Helper', programs: 'C:\\Program Files\\RegulatedSpace', data: 'C:\\ProgramData\\RegulatedSpace', build: 'helper' }

export const exe = (build: string, name: string): string => join(PROGRAMS, build, `${name}.exe`)
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export interface Ran {
  code: number | null
  out: string
}

/** PowerShell 7, which starts the steps of CI, hands down its own modules; Windows PowerShell cannot load them. */
const PLAIN = { ...process.env, PSModulePath: undefined }

const encoded = (script: string): string[] => [
  '-NoProfile', '-OutputFormat', 'Text', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand',
  Buffer.from(`$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'; [Console]::OutputEncoding=New-Object Text.UTF8Encoding $false\n${script}\nexit 0`, 'utf16le').toString('base64')
]

/** Windows PowerShell 5.1 as this account (an elevated administrator in CI); throws when the script fails. */
export function ps(script: string): string {
  const r = spawnSync('powershell.exe', encoded(script), { encoding: 'utf8', timeout: 180_000, env: PLAIN })
  // The log of CI is public: not even a password that dies with the machine belongs there.
  if (r.status !== 0) throw new Error(`PowerShell (${r.status}): ${script.slice(0, 300)}\n${r.stdout}\n${r.stderr}`.replace(/Rs1!\w+/g, '***'))
  return r.stdout.trim()
}

/** The same without standing still: what has to go on meanwhile goes on. */
export function psLater(script: string): Promise<string> {
  return new Promise((done, fail) =>
    execFile('powershell.exe', encoded(script), { encoding: 'utf8', timeout: 180_000, env: PLAIN }, (e, out, err) => (e ? fail(new Error(`PowerShell: ${script.slice(0, 300)}\n${out}\n${err}`)) : done(out.trim())))
  )
}

/** The same while the test goes on; the answer comes with its end. */
export function psMeanwhile(script: string): Promise<string> {
  const p = spawn('powershell.exe', encoded(script), { env: PLAIN, timeout: 180_000, windowsHide: true })
  let out = ''
  for (const from of [p.stdout, p.stderr]) from.setEncoding('utf8').on('data', (text: string) => (out += text))
  const end = new Promise<string>((done, fail) => {
    p.on('error', fail)
    p.on('close', (code) => (code === 0 ? done(out.trim()) : fail(new Error(`PowerShell (${code}): ${script.slice(0, 300)}\n${out}`))))
  })
  // Whoever waits for it hears of a failure; a test that has failed already does not wait.
  end.catch(() => undefined)
  return end
}

export function run(file: string, args: string[], env: NodeJS.ProcessEnv = {}, ms = 180_000): Ran {
  const r = spawnSync(file, args, { encoding: 'utf8', timeout: ms, env: { ...process.env, ...env }, windowsHide: true })
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error) : ''}` }
}

// ------------------------------------------------------------------ accounts

export interface Account {
  name: string
  word: string
  sid: string
}

export function makeAccount(name: string): Account {
  const word = `Rs1!${randomBytes(12).toString('hex')}`
  const sid = ps(`
    $p = ConvertTo-SecureString '${word}' -AsPlainText -Force
    if (Get-LocalUser '${name}' -ErrorAction SilentlyContinue) { Set-LocalUser '${name}' -Password $p } else { New-LocalUser '${name}' -Password $p | Out-Null; Add-LocalGroupMember -SID S-1-5-32-545 -Member '${name}' }
    (Get-LocalUser '${name}').SID.Value`)
  return { name, word, sid }
}

/** A name of its own per run: a new worker of Playwright would count from one again. */
const place = (): string => `${SHARED}\\${randomBytes(6).toString('hex')}`

function start(a: Account, file: string, args: string, wait: boolean): void {
  const script = `
    $c = New-Object PSCredential('${a.name}', (ConvertTo-SecureString '${a.word}' -AsPlainText -Force))
    try { $p = Start-Process '${file}' -ArgumentList '${args}' -Credential $c -WindowStyle Hidden -WorkingDirectory '${SHARED}' -PassThru ${wait ? '-Wait' : ''} }
    # A program quicker than Start-Process, which then complains that there is nothing left to wait for.
    catch { if ("$_" -notmatch 'has exited') { throw } }`
  if (wait) ps(script)
  // Its output would stay open as long as the program it started runs.
  else if (spawnSync('powershell.exe', encoded(script), { stdio: 'ignore', timeout: 60_000, env: PLAIN }).status !== 0) throw new Error(`${file} nie ruszył na koncie ${a.name}`)
}

/** A PowerShell script on an ordinary account: what it wrote with `Say`, errors as „BŁĄD …”. */
export function psAs(a: Account, script: string, wait = true): string {
  const base = place()
  writeFileSync(`${base}.ps1`, `\ufeff$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'\nfunction Say($t) { [IO.File]::AppendAllText('${base}.txt', "$t\`n") }\ntry {\n${script}\n} catch { Say "BŁĄD $($_.Exception.GetBaseException().GetType().Name): $($_.Exception.GetBaseException().Message)" }\n`)
  start(a, 'powershell.exe', `-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ${base}.ps1`, wait)
  return wait ? (existsSync(`${base}.txt`) ? readFileSync(`${base}.txt`, 'utf8').trim() : '') : `${base}.txt`
}

export interface Line {
  re?: number
  ok?: boolean
  code?: string
  error?: string
  type?: string
  scanId?: string
  [key: string]: unknown
}
export interface Step {
  send: Record<string, unknown>
  wait?: string
}

/** rs-agent.exe on an ordinary account, step by step; the answers in order and all lines. */
export function agentAs(a: Account, build: string, steps: Step[]): { answers: Line[]; lines: Line[] } {
  const base = place()
  writeFileSync(`${base}.json`, JSON.stringify(steps))
  start(a, `${PROGRAMS}\\node.exe`, `${PROGRAMS}\\agent-steps.mjs ${exe(build, 'rs-agent')} ${base}.json ${base}.out`, true)
  if (!existsSync(`${base}.out`)) throw new Error(`rs-agent na koncie ${a.name} nic nie zapisał`)
  const r = JSON.parse(readFileSync(`${base}.out`, 'utf8')) as { lines: Line[]; error: string | null }
  if (r.error) throw new Error(`${r.error}: ${JSON.stringify(r.lines)}`)
  return { answers: r.lines.filter((l) => l.re !== undefined), lines: r.lines }
}

// ------------------------------------------------------------------ the agent and the pipe, as this account

class Talk {
  readonly lines: Line[] = []
  closed = false
  private next = 1
  private wake: (() => void)[] = []

  constructor(private readonly write: (text: string | Buffer) => void) {}

  take(line: string): void {
    this.lines.push(JSON.parse(line) as Line)
    this.stir()
  }
  end(): void {
    this.closed = true
    this.stir()
  }
  private stir(): void {
    for (const w of this.wake.splice(0)) w()
  }
  raw(text: string | Buffer): void {
    this.write(text)
  }
  async until(what: (l: Line) => boolean, ms = 60_000): Promise<Line> {
    const end = Date.now() + ms
    for (;;) {
      const found = this.lines.find(what)
      if (found) return found
      if (this.closed || Date.now() > end) throw new Error(`${this.closed ? 'połączenie zamknięte' : 'brak odpowiedzi'}: ${JSON.stringify(this.lines.slice(-5))}`)
      await Promise.race([new Promise<void>((r) => this.wake.push(r)), sleep(500)])
    }
  }
  ask(cmd: string, args: Record<string, unknown> = {}, ms?: number): Promise<Line> {
    const id = this.next++
    this.write(`${JSON.stringify({ ...args, cmd, id })}\n`)
    return this.until((l) => l.re === id, ms)
  }
  async gone(ms = 20_000): Promise<boolean> {
    for (const end = Date.now() + ms; !this.closed && Date.now() < end; ) await sleep(100)
    return this.closed
  }
}

export class Pipe extends Talk {
  private constructor(readonly socket: Socket) {
    super((t) => void socket.write(t))
    socket.on('error', () => undefined)
    socket.on('close', () => this.end())
    createInterface({ input: socket }).on('line', (l) => this.take(l))
  }
  static open(names: Names): Promise<Pipe> {
    return new Promise((done, fail) => {
      const socket = connect(`\\\\.\\pipe\\${names.pipe}`)
      socket.once('error', fail)
      socket.once('connect', () => done(new Pipe(socket)))
    })
  }
  close(): void {
    this.socket.destroy()
  }
}

export class Agent extends Talk {
  private constructor(readonly child: ChildProcess) {
    super((t) => void child.stdin!.write(t))
    child.on('exit', () => this.end())
    createInterface({ input: child.stdout! }).on('line', (l) => this.take(l))
  }
  static open(build: string): Agent {
    return Agent.at(exe(build, 'rs-agent'))
  }
  static at(file: string): Agent {
    return new Agent(spawn(file, [], { stdio: ['pipe', 'pipe', 'inherit'] }))
  }
  service(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
    return this.ask('svc', { call: { ...args, cmd } })
  }
  async close(): Promise<void> {
    this.child.stdin!.end()
    await this.gone()
  }
}

// ------------------------------------------------------------------ the service

export interface Service {
  exists: boolean
  /** 1 stopped, 3 stopping, 4 running */
  state: number
  pid: number
  win32: number
  specific: number
}

export function service(names: Names): Service {
  const r = run('sc.exe', ['queryex', names.service])
  const n = (label: string): number => Number(new RegExp(`${label}\\s*:\\s*(\\d+)`).exec(r.out)?.[1] ?? -1)
  return { exists: r.code === 0, state: n('STATE'), pid: n('PID'), win32: n('WIN32_EXIT_CODE'), specific: n('SERVICE_EXIT_CODE') }
}

export async function untilState(names: Names, state: number, ms = 30_000): Promise<Service> {
  for (const end = Date.now() + ms; ; await sleep(250)) {
    const s = service(names)
    if (s.state === state || Date.now() > end) return s
  }
}

export async function startService(names: Names): Promise<Service> {
  await untilState(names, 1, 1000)
  // Without clients the service ends by itself, and Windows refuses to start one that is just ending: that is asked again.
  for (let again = 0; again < 60 && service(names).state !== 4 && run('sc.exe', ['start', names.service]).code !== 0; again++) await sleep(250)
  return untilState(names, 4)
}

/** A client of the running service: with one it does not end by itself, which it may do between any two other steps. */
export async function holdService(names: Names): Promise<Pipe> {
  for (const end = Date.now() + 60_000; ; await sleep(250)) {
    await startService(names)
    try {
      return await Pipe.open(names)
    } catch (e) {
      if (Date.now() > end) throw e
    }
  }
}

export async function stopService(names: Names): Promise<void> {
  if (service(names).state === 1) return
  run('sc.exe', ['stop', names.service])
  await untilState(names, 1)
}

// ------------------------------------------------------------------ the machine

const BUILDS: [string, string[]][] = [
  ['helper', []],
  ['helper-test', ['--test']],
  ['helper-test-next', ['--test', '--version', '9.9.9', '--out', 'build/helper-test-next']]
]

/** Programs in a folder every account can read, and a folder every account can write to. Builds what CI has not built. */
export function prepare(): void {
  // A failed test starts the file anew (a new worker): the machine is ready then.
  if (existsSync(join(PROGRAMS, 'node.exe'))) return
  for (const [name, args] of BUILDS) {
    if (existsSync(resolve('build', name, 'rs-agent.exe'))) continue
    const r = run(process.execPath, ['scripts/build-helper.mjs', ...args])
    if (r.code !== 0) throw new Error(`${name}: ${r.out}`)
  }
  for (const d of [ROOT, PLACE, SHARED, PROGRAMS]) mkdirSync(d, { recursive: true })
  ps(`icacls '${SHARED}' /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null; icacls '${PLACE}' /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null`)
  for (const [b] of BUILDS) cpSync(resolve('build', b), join(PROGRAMS, b), { recursive: true })
  copyFileSync(process.execPath, join(PROGRAMS, 'node.exe'))
  copyFileSync(resolve('tests/windows/agent-steps.mjs'), join(PROGRAMS, 'agent-steps.mjs'))
}

export const versionOf = (file: string): string => ps(`(Get-Item -LiteralPath '${file}').VersionInfo.ProductVersion`)
export const sddl = (path: string): string => ps(`(Get-Acl -LiteralPath '${path}').Sddl`)
/** The folders in ProgramData that rs-setup pushed aside. */
export const aside = (names: Names): string[] => ps(`Get-ChildItem 'C:\\ProgramData' -Force -Filter '${names.data.split('\\').pop()}.obcy-*' | % FullName`).split(/\r?\n/).filter(Boolean)
