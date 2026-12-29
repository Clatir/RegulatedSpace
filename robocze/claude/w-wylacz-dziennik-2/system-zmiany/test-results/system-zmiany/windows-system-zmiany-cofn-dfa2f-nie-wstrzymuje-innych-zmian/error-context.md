# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\system-zmiany-cofnij.spec.ts >> zgoda na zatrzymanie usługi, która czeka na plik trzymany przez obcy program, nie wstrzymuje innych zmian
- Location: tests\windows\system-zmiany-cofnij.spec.ts:472:3

# Error details

```
Error: {"re":3,"ok":false,"code":"zajete","error":"Trwa inna zmiana. Spróbuj za chwilę."}

expect(received).toMatchObject(expected)

- Expected  - 4
+ Received  + 1

  Object {
-   "change": Object {
-     "id": StringMatching /^[0-9a-f]{32}$/,
-   },
-   "ok": true,
+   "ok": false,
  }
```

```
Error: połączenie zamknięte: [{"type":"alive"},{"type":"alive"},{"type":"alive"},{"type":"alive"},{"re":3,"ok":false,"code":"zajete","error":"Trwa inna zmiana. Spróbuj za chwilę."}]
```

# Test source

```ts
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
  146 |       if (found) return found
> 147 |       if (this.closed || Date.now() > end) throw new Error(`${this.closed ? 'połączenie zamknięte' : 'brak odpowiedzi'}: ${JSON.stringify(this.lines.slice(-5))}`)
      |                                                  ^ Error: połączenie zamknięte: [{"type":"alive"},{"type":"alive"},{"type":"alive"},{"type":"alive"},{"re":3,"ok":false,"code":"zajete","error":"Trwa inna zmiana. Spróbuj za chwilę."}]
  148 |       await Promise.race([new Promise<void>((r) => this.wake.push(r)), sleep(500)])
  149 |     }
  150 |   }
  151 |   ask(cmd: string, args: Record<string, unknown> = {}, ms?: number): Promise<Line> {
  152 |     const id = this.next++
  153 |     this.write(`${JSON.stringify({ ...args, cmd, id })}\n`)
  154 |     return this.until((l) => l.re === id, ms)
  155 |   }
  156 |   async gone(ms = 20_000): Promise<boolean> {
  157 |     for (const end = Date.now() + ms; !this.closed && Date.now() < end; ) await sleep(100)
  158 |     return this.closed
  159 |   }
  160 | }
  161 | 
  162 | export class Pipe extends Talk {
  163 |   private constructor(readonly socket: Socket) {
  164 |     super((t) => void socket.write(t))
  165 |     socket.on('error', () => undefined)
  166 |     socket.on('close', () => this.end())
  167 |     createInterface({ input: socket }).on('line', (l) => this.take(l))
  168 |   }
  169 |   static open(names: Names): Promise<Pipe> {
  170 |     return new Promise((done, fail) => {
  171 |       const socket = connect(`\\\\.\\pipe\\${names.pipe}`)
  172 |       socket.once('error', fail)
  173 |       socket.once('connect', () => done(new Pipe(socket)))
  174 |     })
  175 |   }
  176 |   close(): void {
  177 |     this.socket.destroy()
  178 |   }
  179 | }
  180 | 
  181 | export class Agent extends Talk {
  182 |   private constructor(readonly child: ChildProcess) {
  183 |     super((t) => void child.stdin!.write(t))
  184 |     child.on('exit', () => this.end())
  185 |     createInterface({ input: child.stdout! }).on('line', (l) => this.take(l))
  186 |   }
  187 |   static open(build: string): Agent {
  188 |     return Agent.at(exe(build, 'rs-agent'))
  189 |   }
  190 |   static at(file: string): Agent {
  191 |     return new Agent(spawn(file, [], { stdio: ['pipe', 'pipe', 'inherit'] }))
  192 |   }
  193 |   service(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  194 |     return this.ask('svc', { call: { ...args, cmd } })
  195 |   }
  196 |   async close(): Promise<void> {
  197 |     this.child.stdin!.end()
  198 |     await this.gone()
  199 |   }
  200 | }
  201 | 
  202 | // ------------------------------------------------------------------ the service
  203 | 
  204 | export interface Service {
  205 |   exists: boolean
  206 |   /** 1 stopped, 3 stopping, 4 running */
  207 |   state: number
  208 |   pid: number
  209 |   win32: number
  210 |   specific: number
  211 | }
  212 | 
  213 | export function service(names: Names): Service {
  214 |   const r = run('sc.exe', ['queryex', names.service])
  215 |   const n = (label: string): number => Number(new RegExp(`${label}\\s*:\\s*(\\d+)`).exec(r.out)?.[1] ?? -1)
  216 |   return { exists: r.code === 0, state: n('STATE'), pid: n('PID'), win32: n('WIN32_EXIT_CODE'), specific: n('SERVICE_EXIT_CODE') }
  217 | }
  218 | 
  219 | export async function untilState(names: Names, state: number, ms = 30_000): Promise<Service> {
  220 |   for (const end = Date.now() + ms; ; await sleep(250)) {
  221 |     const s = service(names)
  222 |     if (s.state === state || Date.now() > end) return s
  223 |   }
  224 | }
  225 | 
  226 | export async function startService(names: Names): Promise<Service> {
  227 |   await untilState(names, 1, 1000)
  228 |   const s = service(names)
  229 |   if (s.state !== 4) run('sc.exe', ['start', names.service])
  230 |   return untilState(names, 4)
  231 | }
  232 | 
  233 | export async function stopService(names: Names): Promise<void> {
  234 |   if (service(names).state === 1) return
  235 |   run('sc.exe', ['stop', names.service])
  236 |   await untilState(names, 1)
  237 | }
  238 | 
  239 | // ------------------------------------------------------------------ the machine
  240 | 
  241 | const BUILDS: [string, string[]][] = [
  242 |   ['helper', []],
  243 |   ['helper-test', ['--test']],
  244 |   ['helper-test-next', ['--test', '--version', '9.9.9', '--out', 'build/helper-test-next']]
  245 | ]
  246 | 
  247 | /** Programs in a folder every account can read, and a folder every account can write to. Builds what CI has not built. */
```