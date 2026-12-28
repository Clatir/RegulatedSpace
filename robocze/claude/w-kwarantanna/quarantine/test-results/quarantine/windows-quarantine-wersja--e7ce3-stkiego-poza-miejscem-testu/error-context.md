# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\quarantine.spec.ts >> wersja testowa odmawia wszystkiego poza miejscem testu
- Location: tests\windows\quarantine.spec.ts:1005:1

# Error details

```
Error: połączenie zamknięte: [{"re":1,"ok":true,"items":[{"path":"T:\\Daleko\\plik.txt","dir":false,"record":39,"seq":1,"bytes":0,"files":1}]},{"re":2,"ok":true,"results":[{"path":"T:\\Daleko\\plik.txt","id":"a751a45401754e4cb6cd218e624f9cf3"}]}]
```

# Test source

```ts
  45  |   if (r.status !== 0) throw new Error(`PowerShell (${r.status}): ${script.slice(0, 300)}\n${r.stdout}\n${r.stderr}`.replace(/Rs1!\w+/g, '***'))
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
> 145 |       if (this.closed || Date.now() > end) throw new Error(`${this.closed ? 'połączenie zamknięte' : 'brak odpowiedzi'}: ${JSON.stringify(this.lines.slice(-5))}`)
      |                                                  ^ Error: połączenie zamknięte: [{"re":1,"ok":true,"items":[{"path":"T:\\Daleko\\plik.txt","dir":false,"record":39,"seq":1,"bytes":0,"files":1}]},{"re":2,"ok":true,"results":[{"path":"T:\\Daleko\\plik.txt","id":"a751a45401754e4cb6cd218e624f9cf3"}]}]
  146 |       await Promise.race([new Promise<void>((r) => this.wake.push(r)), sleep(500)])
  147 |     }
  148 |   }
  149 |   ask(cmd: string, args: Record<string, unknown> = {}, ms?: number): Promise<Line> {
  150 |     const id = this.next++
  151 |     this.write(`${JSON.stringify({ ...args, cmd, id })}\n`)
  152 |     return this.until((l) => l.re === id, ms)
  153 |   }
  154 |   async gone(ms = 20_000): Promise<boolean> {
  155 |     for (const end = Date.now() + ms; !this.closed && Date.now() < end; ) await sleep(100)
  156 |     return this.closed
  157 |   }
  158 | }
  159 | 
  160 | export class Pipe extends Talk {
  161 |   private constructor(readonly socket: Socket) {
  162 |     super((t) => void socket.write(t))
  163 |     socket.on('error', () => undefined)
  164 |     socket.on('close', () => this.end())
  165 |     createInterface({ input: socket }).on('line', (l) => this.take(l))
  166 |   }
  167 |   static open(names: Names): Promise<Pipe> {
  168 |     return new Promise((done, fail) => {
  169 |       const socket = connect(`\\\\.\\pipe\\${names.pipe}`)
  170 |       socket.once('error', fail)
  171 |       socket.once('connect', () => done(new Pipe(socket)))
  172 |     })
  173 |   }
  174 |   close(): void {
  175 |     this.socket.destroy()
  176 |   }
  177 | }
  178 | 
  179 | export class Agent extends Talk {
  180 |   private constructor(readonly child: ChildProcess) {
  181 |     super((t) => void child.stdin!.write(t))
  182 |     child.on('exit', () => this.end())
  183 |     createInterface({ input: child.stdout! }).on('line', (l) => this.take(l))
  184 |   }
  185 |   static open(build: string): Agent {
  186 |     return new Agent(spawn(exe(build, 'rs-agent'), [], { stdio: ['pipe', 'pipe', 'inherit'] }))
  187 |   }
  188 |   service(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  189 |     return this.ask('svc', { call: { ...args, cmd } })
  190 |   }
  191 |   async close(): Promise<void> {
  192 |     this.child.stdin!.end()
  193 |     await this.gone()
  194 |   }
  195 | }
  196 | 
  197 | // ------------------------------------------------------------------ the service
  198 | 
  199 | export interface Service {
  200 |   exists: boolean
  201 |   /** 1 stopped, 3 stopping, 4 running */
  202 |   state: number
  203 |   pid: number
  204 |   win32: number
  205 |   specific: number
  206 | }
  207 | 
  208 | export function service(names: Names): Service {
  209 |   const r = run('sc.exe', ['queryex', names.service])
  210 |   const n = (label: string): number => Number(new RegExp(`${label}\\s*:\\s*(\\d+)`).exec(r.out)?.[1] ?? -1)
  211 |   return { exists: r.code === 0, state: n('STATE'), pid: n('PID'), win32: n('WIN32_EXIT_CODE'), specific: n('SERVICE_EXIT_CODE') }
  212 | }
  213 | 
  214 | export async function untilState(names: Names, state: number, ms = 30_000): Promise<Service> {
  215 |   for (const end = Date.now() + ms; ; await sleep(250)) {
  216 |     const s = service(names)
  217 |     if (s.state === state || Date.now() > end) return s
  218 |   }
  219 | }
  220 | 
  221 | export async function startService(names: Names): Promise<Service> {
  222 |   await untilState(names, 1, 1000)
  223 |   const s = service(names)
  224 |   if (s.state !== 4) run('sc.exe', ['start', names.service])
  225 |   return untilState(names, 4)
  226 | }
  227 | 
  228 | export async function stopService(names: Names): Promise<void> {
  229 |   if (service(names).state === 1) return
  230 |   run('sc.exe', ['stop', names.service])
  231 |   await untilState(names, 1)
  232 | }
  233 | 
  234 | // ------------------------------------------------------------------ the machine
  235 | 
  236 | const BUILDS: [string, string[]][] = [
  237 |   ['helper', []],
  238 |   ['helper-test', ['--test']],
  239 |   ['helper-test-next', ['--test', '--version', '9.9.9', '--out', 'build/helper-test-next']]
  240 | ]
  241 | 
  242 | /** Programs in a folder every account can read, and a folder every account can write to. Builds what CI has not built. */
  243 | export function prepare(): void {
  244 |   // A failed test starts the file anew (a new worker): the machine is ready then.
  245 |   if (existsSync(join(PROGRAMS, 'node.exe'))) return
```