# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: windows\siec.spec.ts >> sieć: przerwane w każdym punkcie trwałe usuwanie da się dokończyć, a reszta jest cała
- Location: tests\windows\siec.spec.ts:511:1

# Error details

```
Error: połączenie zamknięte: [{"re":3,"ok":true,"items":[{"path":"N:\\Filmy","dir":true,"record":0,"seq":0,"bytes":3076112,"files":4,"stamp":"97468f8afdbfa8d82a23692452d4cab662baba248d59a536","newest":1798528876975},{"path":"N:\\drugi.txt","dir":false,"record":0,"seq":0,"bytes":8,"files":1,"stamp":"0f73fcb0efa396bde0b5ccfdb8f4da9ae5d552650b33055f","newest":1798528876975},{"path":"N:\\trzeci.txt","dir":false,"record":0,"seq":0,"bytes":8,"files":1,"stamp":"0f73fcb0efa396bde0b5ccfdb8f4da9ae5d552650b33055f","newest":1798528876975}]},{"re":4,"ok":true,"results":[{"path":"N:\\Filmy","id":"siec-cc5c39c6d7da44e5acf9163004538b98"},{"path":"N:\\drugi.txt","id":"siec-4cacf3b08e24400a879f540b8b1d0657"},{"path":"N:\\trzeci.txt","id":"siec-08089b799bd44b2ca17f9f23b60eca2f"}]},{"re":5,"ok":true,"files":5,"bytes":3076120,"paths":["N:\\Filmy","N:\\drugi.txt"],"proof":"8aca6c913e23c7043190166315c7038efbe428e6eb0c7521139582afccec6e84"},{"re":6,"ok":true,"ticketId":"ff9d4a6ebeaf450aa2f8541849e9c7d1","summary":"Usuń trwale z dysku sieciowego: 5 plików, 2,9 MB"},{"re":7,"ok":true,"files":5,"bytes":3076120,"results":[{"id":"siec-cc5c39c6d7da44e5acf9163004538b98"},{"id":"siec-4cacf3b08e24400a879f540b8b1d0657"}]}]
```

# Test source

```ts
  54  | }
  55  | 
  56  | export function run(file: string, args: string[], env: NodeJS.ProcessEnv = {}, ms = 180_000): Ran {
  57  |   const r = spawnSync(file, args, { encoding: 'utf8', timeout: ms, env: { ...process.env, ...env }, windowsHide: true })
  58  |   return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? String(r.error) : ''}` }
  59  | }
  60  | 
  61  | // ------------------------------------------------------------------ accounts
  62  | 
  63  | export interface Account {
  64  |   name: string
  65  |   word: string
  66  |   sid: string
  67  | }
  68  | 
  69  | export function makeAccount(name: string): Account {
  70  |   const word = `Rs1!${randomBytes(12).toString('hex')}`
  71  |   const sid = ps(`
  72  |     $p = ConvertTo-SecureString '${word}' -AsPlainText -Force
  73  |     if (Get-LocalUser '${name}' -ErrorAction SilentlyContinue) { Set-LocalUser '${name}' -Password $p } else { New-LocalUser '${name}' -Password $p | Out-Null; Add-LocalGroupMember -SID S-1-5-32-545 -Member '${name}' }
  74  |     (Get-LocalUser '${name}').SID.Value`)
  75  |   return { name, word, sid }
  76  | }
  77  | 
  78  | /** A name of its own per run: a new worker of Playwright would count from one again. */
  79  | const place = (): string => `${SHARED}\\${randomBytes(6).toString('hex')}`
  80  | 
  81  | function start(a: Account, file: string, args: string, wait: boolean): void {
  82  |   const script = `
  83  |     $c = New-Object PSCredential('${a.name}', (ConvertTo-SecureString '${a.word}' -AsPlainText -Force))
  84  |     try { $p = Start-Process '${file}' -ArgumentList '${args}' -Credential $c -WindowStyle Hidden -WorkingDirectory '${SHARED}' -PassThru ${wait ? '-Wait' : ''} }
  85  |     # A program quicker than Start-Process, which then complains that there is nothing left to wait for.
  86  |     catch { if ("$_" -notmatch 'has exited') { throw } }`
  87  |   if (wait) ps(script)
  88  |   // Its output would stay open as long as the program it started runs.
  89  |   else if (spawnSync('powershell.exe', encoded(script), { stdio: 'ignore', timeout: 60_000, env: PLAIN }).status !== 0) throw new Error(`${file} nie ruszył na koncie ${a.name}`)
  90  | }
  91  | 
  92  | /** A PowerShell script on an ordinary account: what it wrote with `Say`, errors as „BŁĄD …”. */
  93  | export function psAs(a: Account, script: string, wait = true): string {
  94  |   const base = place()
  95  |   writeFileSync(`${base}.ps1`, `\ufeff$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'\nfunction Say($t) { [IO.File]::AppendAllText('${base}.txt', "$t\`n") }\ntry {\n${script}\n} catch { Say "BŁĄD $($_.Exception.GetBaseException().GetType().Name): $($_.Exception.GetBaseException().Message)" }\n`)
  96  |   start(a, 'powershell.exe', `-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ${base}.ps1`, wait)
  97  |   return wait ? (existsSync(`${base}.txt`) ? readFileSync(`${base}.txt`, 'utf8').trim() : '') : `${base}.txt`
  98  | }
  99  | 
  100 | export interface Line {
  101 |   re?: number
  102 |   ok?: boolean
  103 |   code?: string
  104 |   error?: string
  105 |   type?: string
  106 |   scanId?: string
  107 |   [key: string]: unknown
  108 | }
  109 | export interface Step {
  110 |   send: Record<string, unknown>
  111 |   wait?: string
  112 | }
  113 | 
  114 | /** rs-agent.exe on an ordinary account, step by step; the answers in order and all lines. */
  115 | export function agentAs(a: Account, build: string, steps: Step[]): { answers: Line[]; lines: Line[] } {
  116 |   const base = place()
  117 |   writeFileSync(`${base}.json`, JSON.stringify(steps))
  118 |   start(a, `${PROGRAMS}\\node.exe`, `${PROGRAMS}\\agent-steps.mjs ${exe(build, 'rs-agent')} ${base}.json ${base}.out`, true)
  119 |   if (!existsSync(`${base}.out`)) throw new Error(`rs-agent na koncie ${a.name} nic nie zapisał`)
  120 |   const r = JSON.parse(readFileSync(`${base}.out`, 'utf8')) as { lines: Line[]; error: string | null }
  121 |   if (r.error) throw new Error(`${r.error}: ${JSON.stringify(r.lines)}`)
  122 |   return { answers: r.lines.filter((l) => l.re !== undefined), lines: r.lines }
  123 | }
  124 | 
  125 | // ------------------------------------------------------------------ the agent and the pipe, as this account
  126 | 
  127 | class Talk {
  128 |   readonly lines: Line[] = []
  129 |   closed = false
  130 |   private next = 1
  131 |   private wake: (() => void)[] = []
  132 | 
  133 |   constructor(private readonly write: (text: string | Buffer) => void) {}
  134 | 
  135 |   take(line: string): void {
  136 |     this.lines.push(JSON.parse(line) as Line)
  137 |     this.stir()
  138 |   }
  139 |   end(): void {
  140 |     this.closed = true
  141 |     this.stir()
  142 |   }
  143 |   private stir(): void {
  144 |     for (const w of this.wake.splice(0)) w()
  145 |   }
  146 |   raw(text: string | Buffer): void {
  147 |     this.write(text)
  148 |   }
  149 |   async until(what: (l: Line) => boolean, ms = 60_000): Promise<Line> {
  150 |     const end = Date.now() + ms
  151 |     for (;;) {
  152 |       const found = this.lines.find(what)
  153 |       if (found) return found
> 154 |       if (this.closed || Date.now() > end) throw new Error(`${this.closed ? 'połączenie zamknięte' : 'brak odpowiedzi'}: ${JSON.stringify(this.lines.slice(-5))}`)
      |                                                  ^ Error: połączenie zamknięte: [{"re":3,"ok":true,"items":[{"path":"N:\\Filmy","dir":true,"record":0,"seq":0,"bytes":3076112,"files":4,"stamp":"97468f8afdbfa8d82a23692452d4cab662baba248d59a536","newest":1798528876975},{"path":"N:\\drugi.txt","dir":false,"record":0,"seq":0,"bytes":8,"files":1,"stamp":"0f73fcb0efa396bde0b5ccfdb8f4da9ae5d552650b33055f","newest":1798528876975},{"path":"N:\\trzeci.txt","dir":false,"record":0,"seq":0,"bytes":8,"files":1,"stamp":"0f73fcb0efa396bde0b5ccfdb8f4da9ae5d552650b33055f","newest":1798528876975}]},{"re":4,"ok":true,"results":[{"path":"N:\\Filmy","id":"siec-cc5c39c6d7da44e5acf9163004538b98"},{"path":"N:\\drugi.txt","id":"siec-4cacf3b08e24400a879f540b8b1d0657"},{"path":"N:\\trzeci.txt","id":"siec-08089b799bd44b2ca17f9f23b60eca2f"}]},{"re":5,"ok":true,"files":5,"bytes":3076120,"paths":["N:\\Filmy","N:\\drugi.txt"],"proof":"8aca6c913e23c7043190166315c7038efbe428e6eb0c7521139582afccec6e84"},{"re":6,"ok":true,"ticketId":"ff9d4a6ebeaf450aa2f8541849e9c7d1","summary":"Usuń trwale z dysku sieciowego: 5 plików, 2,9 MB"},{"re":7,"ok":true,"files":5,"bytes":3076120,"results":[{"id":"siec-cc5c39c6d7da44e5acf9163004538b98"},{"id":"siec-4cacf3b08e24400a879f540b8b1d0657"}]}]
  155 |       await Promise.race([new Promise<void>((r) => this.wake.push(r)), sleep(500)])
  156 |     }
  157 |   }
  158 |   ask(cmd: string, args: Record<string, unknown> = {}, ms?: number): Promise<Line> {
  159 |     const id = this.next++
  160 |     this.write(`${JSON.stringify({ ...args, cmd, id })}\n`)
  161 |     return this.until((l) => l.re === id, ms)
  162 |   }
  163 |   async gone(ms = 20_000): Promise<boolean> {
  164 |     for (const end = Date.now() + ms; !this.closed && Date.now() < end; ) await sleep(100)
  165 |     return this.closed
  166 |   }
  167 | }
  168 | 
  169 | export class Pipe extends Talk {
  170 |   private constructor(readonly socket: Socket) {
  171 |     super((t) => void socket.write(t))
  172 |     socket.on('error', () => undefined)
  173 |     socket.on('close', () => this.end())
  174 |     createInterface({ input: socket }).on('line', (l) => this.take(l))
  175 |   }
  176 |   static open(names: Names): Promise<Pipe> {
  177 |     return new Promise((done, fail) => {
  178 |       const socket = connect(`\\\\.\\pipe\\${names.pipe}`)
  179 |       socket.once('error', fail)
  180 |       socket.once('connect', () => done(new Pipe(socket)))
  181 |     })
  182 |   }
  183 |   close(): void {
  184 |     this.socket.destroy()
  185 |   }
  186 | }
  187 | 
  188 | export class Agent extends Talk {
  189 |   private constructor(readonly child: ChildProcess) {
  190 |     super((t) => void child.stdin!.write(t))
  191 |     child.on('exit', () => this.end())
  192 |     createInterface({ input: child.stdout! }).on('line', (l) => this.take(l))
  193 |   }
  194 |   static open(build: string): Agent {
  195 |     return Agent.at(exe(build, 'rs-agent'))
  196 |   }
  197 |   static at(file: string): Agent {
  198 |     return new Agent(spawn(file, [], { stdio: ['pipe', 'pipe', 'inherit'] }))
  199 |   }
  200 |   service(cmd: string, args: Record<string, unknown> = {}): Promise<Line> {
  201 |     return this.ask('svc', { call: { ...args, cmd } })
  202 |   }
  203 |   async close(): Promise<void> {
  204 |     this.child.stdin!.end()
  205 |     await this.gone()
  206 |   }
  207 | }
  208 | 
  209 | // ------------------------------------------------------------------ the service
  210 | 
  211 | export interface Service {
  212 |   exists: boolean
  213 |   /** 1 stopped, 3 stopping, 4 running */
  214 |   state: number
  215 |   pid: number
  216 |   win32: number
  217 |   specific: number
  218 | }
  219 | 
  220 | export function service(names: Names): Service {
  221 |   const r = run('sc.exe', ['queryex', names.service])
  222 |   const n = (label: string): number => Number(new RegExp(`${label}\\s*:\\s*(\\d+)`).exec(r.out)?.[1] ?? -1)
  223 |   return { exists: r.code === 0, state: n('STATE'), pid: n('PID'), win32: n('WIN32_EXIT_CODE'), specific: n('SERVICE_EXIT_CODE') }
  224 | }
  225 | 
  226 | export async function untilState(names: Names, state: number, ms = 30_000): Promise<Service> {
  227 |   for (const end = Date.now() + ms; ; await sleep(250)) {
  228 |     const s = service(names)
  229 |     if (s.state === state || Date.now() > end) return s
  230 |   }
  231 | }
  232 | 
  233 | export async function startService(names: Names): Promise<Service> {
  234 |   await untilState(names, 1, 1000)
  235 |   // Without clients the service ends by itself, and Windows refuses to start one that is just ending: that is asked again.
  236 |   for (let again = 0; again < 60 && service(names).state !== 4 && run('sc.exe', ['start', names.service]).code !== 0; again++) await sleep(250)
  237 |   return untilState(names, 4)
  238 | }
  239 | 
  240 | /** A client of the running service: with one it does not end by itself, which it may do between any two other steps. */
  241 | export async function holdService(names: Names): Promise<Pipe> {
  242 |   for (const end = Date.now() + 60_000; ; await sleep(250)) {
  243 |     await startService(names)
  244 |     try {
  245 |       return await Pipe.open(names)
  246 |     } catch (e) {
  247 |       if (Date.now() > end) throw e
  248 |     }
  249 |   }
  250 | }
  251 | 
  252 | export async function stopService(names: Names): Promise<void> {
  253 |   if (service(names).state === 1) return
  254 |   run('sc.exe', ['stop', names.service])
```